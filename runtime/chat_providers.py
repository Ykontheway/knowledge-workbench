"""非流式模型请求；有界超时、禁止重定向，统一输出与错误类别。"""
import json
import os
import re
import socket
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from chat_contract import model_profile
from library_store import LibraryError


class ProviderFailure(Exception):
    def __init__(self, code, retryable=False):
        self.code, self.retryable = code, retryable
        super().__init__(code)


def validate_url(value):
    try:
        parsed = urlsplit(value)
        if (parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password
                or parsed.query or parsed.fragment or re.search(r'[\s\\\x00-\x1f]', value)
                or (parsed.scheme == 'http' and parsed.hostname not in ('127.0.0.1', 'localhost', '::1'))):
            raise ValueError()
        if parsed.port is not None and not 1 <= parsed.port <= 65535: raise ValueError()
    except ValueError:
        raise LibraryError('chat_model_url_invalid', 400) from None
    return value.rstrip('/')


def classify(text):
    if re.search(r'翻译|translate|translation', text, re.I): return 'translation'
    if re.search(r'```|代码|编程|debug|bug|typescript|python|函数|重构', text, re.I): return 'code'
    if re.search(r'推理|证明|数学|分析|reason|prove|比较|方案', text, re.I): return 'reasoning'
    return 'general'


def route_models(profiles, request, input_text):
    enabled = [p for p in profiles if p['enabled']]
    category = request['category'] if request['category'] != 'auto' else classify(input_text)
    if request['mode'] == 'manual':
        chosen = next((p for p in enabled if p['id'] == request['modelId']), None)
        if chosen is None: raise LibraryError('chat_model_missing', 400)
        ordered = [chosen] + [p for p in enabled if p != chosen]
        reason = '手动选择 ' + chosen['label']
    else:
        preferred = [p for p in enabled if category in p['categories']]
        ordered = preferred + [p for p in enabled if p not in preferred]
        reason = '任务类别 ' + category + '；按类别匹配和配置顺序选择'
    if not ordered: raise LibraryError('chat_model_missing', 400)
    return ordered[:3] if request['fallback'] else ordered[:1], category, reason


def prompt_messages(messages, allow_text_only):
    result = []
    for message in messages:
        original = message.get('metadata', {}).get('original', {})
        lossy = message['role'] == 'tool' or bool(original.get('tool_calls') or original.get('attachments'))
        for block in message.get('blocks', []):
            if not (isinstance(block, str) or isinstance(block, dict) and block.get('type') in ('text', 'input_text', 'output_text')):
                lossy = True
        if lossy and not allow_text_only:
            raise LibraryError('chat_text_only_confirmation_required', 422)
        body = message['content']
        if message['role'] == 'tool': body = '[历史工具结果，仅作为文本资料]\n' + body
        if body: result.append({'role': 'user' if message['role'] == 'tool' else message['role'], 'content': body})
    if not result: raise LibraryError('chat_context_empty', 400)
    return result


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class ModelTransport:
    def __init__(self):
        self.secrets = {}

    def set_secret(self, profile_id, value):
        if not isinstance(value, str) or len(value) > 4096 or any(ord(c) < 33 or ord(c) > 126 for c in value):
            raise LibraryError('chat_key_invalid', 400)
        if value: self.secrets[profile_id] = value
        else: self.secrets.pop(profile_id, None)

    def key(self, profile):
        return self.secrets.get(profile['id']) or (os.environ.get(profile['keyEnv'], '') if profile['keyEnv'] else '')

    def ready(self, profile):
        return bool(self.key(profile)) or urlsplit(profile['baseUrl']).scheme == 'http'

    def call(self, profile, messages):
        model_profile(profile)
        base = validate_url(profile['baseUrl'])
        key = self.key(profile)
        if not key and urlsplit(base).scheme != 'http': raise ProviderFailure('credentials_missing', True)
        if any(ord(c) < 33 or ord(c) > 126 for c in key): raise ProviderFailure('credentials_invalid', True)
        headers = {'Content-Type': 'application/json', 'Accept': 'application/json'}
        provider = profile['provider']
        if provider == 'openai':
            url = base + '/chat/completions'
            payload = {'model': profile['model'], 'messages': messages, 'max_tokens': profile['maxOutputTokens'], 'stream': False}
            if key: headers['Authorization'] = 'Bearer ' + key
        elif provider == 'anthropic':
            url = base + '/messages'
            headers.update({'x-api-key': key, 'anthropic-version': '2023-06-01'})
            payload = {'model': profile['model'], 'messages': [m for m in messages if m['role'] != 'system'],
                       'max_tokens': profile['maxOutputTokens']}
            systems = [m['content'] for m in messages if m['role'] == 'system']
            if systems: payload['system'] = '\n\n'.join(systems)
        else:
            url = base + '/models/' + quote(profile['model'], safe='') + ':generateContent'
            headers['x-goog-api-key'] = key
            payload = {'contents': [{'role': 'model' if m['role'] == 'assistant' else 'user', 'parts': [{'text': m['content']}]}
                                    for m in messages if m['role'] != 'system'],
                       'generationConfig': {'maxOutputTokens': profile['maxOutputTokens']}}
            systems = [m['content'] for m in messages if m['role'] == 'system']
            if systems: payload['systemInstruction'] = {'parts': [{'text': '\n\n'.join(systems)}]}
        started = time.monotonic()
        request = Request(url, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'), headers=headers, method='POST')
        try:
            with build_opener(NoRedirect).open(request, timeout=18) as response:
                # Socket timeout alone does not bound a slow-drip response. Check the total deadline between reads.
                chunks, size = [], 0
                while True:
                    chunk = response.read1(64 * 1024)
                    if time.monotonic() - started > 20: raise ProviderFailure('timeout', True)
                    if not chunk: break
                    chunks.append(chunk); size += len(chunk)
                    if size > 1024 * 1024: raise ProviderFailure('response_too_large', True)
                data = json.loads(b''.join(chunks))
        except HTTPError as exc:
            code = exc.code; exc.close()
            raise ProviderFailure('http_' + str(code), code in (401, 403, 404, 408, 409, 429) or code >= 500) from None
        except (TimeoutError, socket.timeout):
            raise ProviderFailure('timeout', True) from None
        except (URLError, OSError):
            raise ProviderFailure('network_error', True) from None
        except (ValueError, UnicodeError):
            raise ProviderFailure('response_invalid', True) from None
        try:
            if provider == 'openai':
                choice = data['choices'][0]
                body, finish, usage = choice['message']['content'], choice.get('finish_reason'), data.get('usage', {})
            elif provider == 'anthropic':
                body = '\n'.join(b['text'] for b in data['content'] if b.get('type') == 'text')
                finish, usage = data.get('stop_reason'), data.get('usage', {})
            else:
                choice = data['candidates'][0]
                body = '\n'.join(b['text'] for b in choice['content']['parts'] if 'text' in b and not b.get('thought'))
                finish, usage = choice.get('finishReason'), data.get('usageMetadata', {})
            if not isinstance(body, str) or not body.strip(): raise ValueError()
            if len(body) > 200000: raise ProviderFailure('response_too_large', True)
            # A misconfigured compatible server must not reflect credentials into session exports.
            protected = [key, os.environ.get('KNOWLEDGE_API_KEY', ''), os.environ.get('KNOWLEDGE_IMPORT_KEY', '')]
            if any(secret and secret in body for secret in protected): raise ProviderFailure('credential_reflection', False)
            usage = {k: v for k, v in usage.items() if isinstance(k, str) and len(k) < 100 and type(v) is int and 0 <= v <= 1000000000} if isinstance(usage, dict) else {}
            return {'content': body, 'finishReason': str(finish)[:100], 'usage': usage}
        except (KeyError, IndexError, TypeError, ValueError):
            raise ProviderFailure('response_invalid_or_blocked', False) from None
