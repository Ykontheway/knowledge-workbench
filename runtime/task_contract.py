"""D14 决策与交接字段，以及确定性任务／交接导出。"""
import json
import re
from uuid import UUID
from library_store import LibraryError

BASE_KEYS = {'title', 'body', 'state'}
EXTENDED_KEYS = BASE_KEYS | {'decisions', 'handoff'}


def plain(value, maximum, nonempty=False):
    return (isinstance(value, str) and len(value) <= maximum and (not nonempty or bool(value.strip()))
            and not any(ord(c) < 32 and c not in '\n\r\t' for c in value))


def extended(value):
    decisions = value.get('decisions', [])
    handoff = value.get('handoff', {'summary': '', 'todos': []})
    if not isinstance(decisions, list) or len(decisions) > 20:
        raise LibraryError('task_invalid', 400)
    identifiers = set()
    for decision in decisions:
        if (not isinstance(decision, dict) or set(decision) != {'id', 'text', 'status'}
                or not plain(decision['text'], 1000, True) or decision['status'] not in ('candidate', 'confirmed')):
            raise LibraryError('task_invalid', 400)
        try:
            if str(UUID(decision['id'])) != decision['id'] or decision['id'] in identifiers:
                raise ValueError()
        except (ValueError, TypeError, AttributeError):
            raise LibraryError('task_invalid', 400) from None
        identifiers.add(decision['id'])
    if (not isinstance(handoff, dict) or set(handoff) != {'summary', 'todos'} or not plain(handoff['summary'], 2000)
            or not isinstance(handoff['todos'], list) or len(handoff['todos']) > 20
            or not all(plain(todo, 300, True) for todo in handoff['todos'])):
        raise LibraryError('task_invalid', 400)
    return {'decisions': decisions, 'handoff': handoff}


def block(text):
    fence = '`' * max(3, 1 + max((len(m.group()) for m in re.finditer(r'`+', text)), default=0))
    return f'{fence}text\n{text}\n{fence}\n'


def task_markdown(identifier, value):
    content = f'# Knowledge 任务\n\n任务 ID：{identifier}\n标题：{json.dumps(value["title"], ensure_ascii=False)}\n状态：{value["state"]}\n\n## 工作内容\n\n{block(value["body"])}'
    extra = extended(value)
    if 'decisions' in value or 'handoff' in value:
        for status, name in [('confirmed', '已确认决策'), ('candidate', '候选决策（尚未确认）')]:
            content += f'\n## {name}\n\n'
            entries = [d for d in extra['decisions'] if d['status'] == status]
            content += ''.join(f'决策 ID：{d["id"]}\n\n{block(d["text"])}\n' for d in entries) or '无\n'
        content += '\n## 交接摘要\n\n' + block(extra['handoff']['summary'])
        content += '\n## 待办\n\n' + ''.join(block(todo) for todo in extra['handoff']['todos'])
    return content.encode('utf-8')


def handoff_markdown(item):
    doc = item.get('document')
    document = f'文档 ID：{doc["id"]}\n文档 SHA-256：{doc["checksum"]}\n来源 ID：{doc["sourceId"]}' if doc else '索引尚未确认；暂无可核对的文档版本。'
    extra = extended(item)
    return (f'# Knowledge 任务交接\n\n任务 ID：{item["id"]}\n任务版本：{item["revision"]}\n'
            f'资料库 ID：{item["libraryId"]}\n更新时间：{item["updatedAt"]}\n{document}\n\n'
            + task_markdown(item['id'], {k: item[k] for k in BASE_KEYS} | extra).decode('utf-8'))
