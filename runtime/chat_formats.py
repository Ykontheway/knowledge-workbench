"""已知 JSON 格式的显式转换；未知内容保存在 source.raw，附件不伪装为可迁移文件。"""
import copy
from chat_contract import bounded, new_session, now, uid, validate_session, MAX_MESSAGES
from library_store import LibraryError


def content(raw):
    if isinstance(raw, str):
        return raw, [{'type': 'text', 'text': raw}]
    if isinstance(raw, dict):
        parts = raw.get('parts', [])
        if isinstance(parts, list):
            return '\n'.join(p for p in parts if isinstance(p, str)), copy.deepcopy(parts)
        return '', [copy.deepcopy(raw)]
    if isinstance(raw, list):
        texts = [p.get('text', '') for p in raw if isinstance(p, dict) and p.get('type') in ('text', 'input_text', 'output_text')]
        return '\n'.join(t for t in texts if isinstance(t, str)), copy.deepcopy(raw)
    return '', []


def message(raw, parent=None):
    role = raw.get('role', raw.get('sender', 'user'))
    if role == 'human': role = 'user'
    if role == 'developer': role = 'system'
    if role not in ('user', 'assistant', 'system', 'tool'):
        raise LibraryError('chat_role_unsupported', 422)
    body, blocks = content(raw.get('content', raw.get('text', '')))
    return dict(id=uid(), parentId=parent, role=role, content=body, blocks=blocks,
                createdAt=str(raw.get('created_at', raw.get('create_time', now()))), metadata={'original': copy.deepcopy(raw)})


def import_chats(value, format_name):
    bounded(value)
    if format_name == 'workbench':
        items = value.get('sessions') if isinstance(value, dict) and value.get('format') == 'knowledge-chat-archive' else [value]
        if not isinstance(items, list) or not 1 <= len(items) <= 50:
            raise LibraryError('chat_import_invalid', 400)
        sessions = [copy.deepcopy(validate_session(item)) for item in items]
        for session in sessions:
            for request in session['requests']:
                if request['status'] == 'pending': request['status'] = 'interrupted'
        return sessions
    if format_name not in ('openai', 'chatgpt', 'claude'):
        raise LibraryError('chat_format_unsupported', 415)
    if format_name == 'openai':
        items = [value if isinstance(value, dict) else {'messages': value}]
    else:
        items = value if isinstance(value, list) else [value]
    if not 1 <= len(items) <= 50:
        raise LibraryError('chat_import_invalid', 400)
    result = []
    for item in items:
        if not isinstance(item, dict): raise LibraryError('chat_import_invalid', 400)
        session = new_session(str(item.get('title', item.get('name', '导入的聊天')))[:160] or '导入的聊天')
        session['source'] = {'format': format_name, 'raw': copy.deepcopy(item)}
        if format_name == 'chatgpt':
            mapping = item.get('mapping')
            if not isinstance(mapping, dict) or len(mapping) > MAX_MESSAGES + 100:
                raise LibraryError('chat_import_invalid', 400)
            converted = {}
            for key, node in mapping.items():
                if not isinstance(node, dict): raise LibraryError('chat_import_invalid', 400)
                raw = node.get('message')
                if raw:
                    if not isinstance(raw, dict): raise LibraryError('chat_import_invalid', 400)
                    converted[key] = message({**raw, 'role': raw.get('author', {}).get('role')})
            def parent(key):
                seen = set()
                while key is not None and key not in converted:
                    if key in seen or key not in mapping: raise LibraryError('chat_parent_missing', 400)
                    seen.add(key); key = mapping[key].get('parent')
                return converted[key]['id'] if key in converted else None
            for key, converted_message in converted.items():
                converted_message['parentId'] = parent(mapping[key].get('parent'))
            session['messages'] = list(converted.values())
            current = item.get('current_node')
            session['activeLeafId'] = parent(current) if current is not None else (session['messages'][-1]['id'] if session['messages'] else None)
        else:
            rows = item.get('chat_messages') if format_name == 'claude' else item.get('messages')
            if not isinstance(rows, list) or len(rows) > MAX_MESSAGES:
                raise LibraryError('chat_import_invalid', 400)
            for raw in rows:
                if not isinstance(raw, dict): raise LibraryError('chat_import_invalid', 400)
                converted_message = message(raw, session['activeLeafId'])
                session['messages'].append(converted_message)
                session['activeLeafId'] = converted_message['id']
        session['warnings'] = ['原始 JSON 已保留；附件引用不等于附件文件，工具执行状态和客户端私有状态不会自动恢复。']
        result.append(validate_session(session))
    bounded(result)
    return result


def markdown(session):
    lines = ['# ' + session['title'], '', '会话：' + session['id'], '', '> Markdown 用于阅读和交接；消息树、原始字段与路由记录请用 Knowledge JSON 保存。', '']
    for message in session['messages']:
        lines.extend(['## ' + message['role'], '', '消息：' + message['id'] + ' · 父消息：' + str(message.get('parentId')), '', message['content'], ''])
    return '\n'.join(lines)
