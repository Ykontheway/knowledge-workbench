"""跨模型会话契约：消息树、原始记录与可审计的生成尝试。"""
import json
import re
from datetime import UTC, datetime
from uuid import UUID, uuid4
from library_store import LibraryError

MAX_CHAT_BYTES = 4 * 1024 * 1024
MAX_MESSAGES = 2000
ROLES = {'system', 'user', 'assistant', 'tool'}


def now():
    return datetime.now(UTC).isoformat()


def uid():
    return str(uuid4())


def identifier(value):
    try:
        if str(UUID(value)) != value:
            raise ValueError()
        return value
    except (ValueError, TypeError, AttributeError):
        raise LibraryError('chat_id_invalid', 400) from None


def text(value, maximum=16000, empty=True):
    if (not isinstance(value, str) or len(value) > maximum or '\x00' in value
            or (not empty and not value.strip())):
        raise LibraryError('chat_text_invalid', 400)
    return value


def bounded(value):
    try:
        encoded = json.dumps(value, ensure_ascii=False, allow_nan=False)
        if len(encoded.encode('utf-8')) > MAX_CHAT_BYTES:
            raise LibraryError('chat_too_large', 413)
        return encoded
    except (ValueError, TypeError, UnicodeError, RecursionError):
        raise LibraryError('chat_invalid', 400) from None


def new_session(title='新会话'):
    return dict(schemaVersion=1, format='knowledge-chat', id=uid(), title=text(title, 160, False),
                createdAt=now(), updatedAt=now(), messages=[], activeLeafId=None,
                requests=[], source={'format': 'workbench'}, warnings=[])


def validate_session(value):
    bounded(value)
    if not isinstance(value, dict) or value.get('schemaVersion') != 1 or value.get('format') != 'knowledge-chat':
        raise LibraryError('chat_format_invalid', 400)
    identifier(value.get('id'))
    text(value.get('title'), 160, False)
    for field in ('createdAt', 'updatedAt'):
        text(value.get(field), 80, False)
    messages = value.get('messages')
    if not isinstance(messages, list) or len(messages) > MAX_MESSAGES:
        raise LibraryError('chat_messages_invalid', 400)
    ids = set()
    for message in messages:
        if not isinstance(message, dict) or message.get('role') not in ROLES:
            raise LibraryError('chat_message_invalid', 400)
        mid = identifier(message.get('id'))
        if mid in ids:
            raise LibraryError('chat_message_duplicate', 400)
        ids.add(mid)
        text(message.get('content'), 200000)
        if not isinstance(message.get('blocks', []), list) or not isinstance(message.get('metadata', {}), dict):
            raise LibraryError('chat_message_invalid', 400)
    parents = {m['id']: m.get('parentId') for m in messages}
    for mid, parent in parents.items():
        if parent is not None and parent not in ids:
            raise LibraryError('chat_parent_missing', 400)
        seen = set()
        while mid is not None:
            if mid in seen:
                raise LibraryError('chat_cycle_invalid', 400)
            seen.add(mid)
            mid = parents[mid]
    if value.get('activeLeafId') is not None and value['activeLeafId'] not in ids:
        raise LibraryError('chat_leaf_invalid', 400)
    if not isinstance(value.get('requests'), list) or not isinstance(value.get('warnings'), list) or not isinstance(value.get('source'), dict):
        raise LibraryError('chat_invalid', 400)
    for warning in value['warnings']: text(warning, 2000)
    # Imported generation records are historical; they never resume network calls.
    for request in value['requests']:
        if not isinstance(request, dict) or request.get('status') not in ('pending', 'completed', 'failed', 'interrupted'):
            raise LibraryError('chat_request_invalid', 400)
        identifier(request.get('id'))
        if not isinstance(request.get('attempts'), list):
            raise LibraryError('chat_request_invalid', 400)
        text(request.get('reason'), 1000)
        text(request.get('category'), 100)
        text(request.get('mode'), 100)
        if request.get('error') is not None: text(request['error'], 200)
        for attempt in request['attempts']:
            if not isinstance(attempt, dict) or attempt.get('status') not in ('completed', 'failed'):
                raise LibraryError('chat_request_invalid', 400)
            for field in ('modelId', 'provider', 'model'): text(attempt.get(field), 200)
            for field in ('durationMs', 'inputChars'):
                if type(attempt.get(field)) is not int or attempt[field] < 0: raise LibraryError('chat_request_invalid', 400)
            if attempt.get('error') is not None: text(attempt['error'], 200)
    return value


def branch(session, leaf=None):
    by_id = {m['id']: m for m in session['messages']}
    current = session['activeLeafId'] if leaf is None else leaf
    result = []
    while current is not None:
        if current not in by_id or len(result) > MAX_MESSAGES:
            raise LibraryError('chat_leaf_invalid', 400)
        message = by_id[current]
        result.append(message)
        current = message.get('parentId')
    return list(reversed(result))


def model_profile(value):
    fields = {'id', 'label', 'provider', 'baseUrl', 'model', 'keyEnv', 'categories', 'maxInputChars', 'maxOutputTokens', 'enabled'}
    if not isinstance(value, dict) or set(value) != fields or not isinstance(value.get('id'), str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,63}', value.get('id', '')):
        raise LibraryError('chat_model_invalid', 400)
    for key, size in [('label', 100), ('model', 200), ('baseUrl', 2048)]:
        text(value.get(key), size, False)
    if value['provider'] not in ('openai', 'anthropic', 'gemini') or type(value['enabled']) is not bool:
        raise LibraryError('chat_model_invalid', 400)
    if not isinstance(value['keyEnv'], str) or value['keyEnv'] and not re.fullmatch(r'[A-Z][A-Z0-9_]{0,99}', value['keyEnv']):
        raise LibraryError('chat_model_invalid', 400)
    if not isinstance(value['categories'], list) or any(c not in ('general', 'code', 'reasoning', 'translation') for c in value['categories']):
        raise LibraryError('chat_model_invalid', 400)
    if (type(value['maxInputChars']) is not int or not 1000 <= value['maxInputChars'] <= 1000000
            or type(value['maxOutputTokens']) is not int or not 1 <= value['maxOutputTokens'] <= 32000):
        raise LibraryError('chat_model_invalid', 400)
    return value
