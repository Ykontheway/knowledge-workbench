"""核对导出的客户端工具记录；不把模型自述或 SDK 自检当作客户端验收。"""
import hashlib
import json
from datetime import UTC, datetime
from knowledge.mcp.models import EvidenceDTO, SearchDTO

MAX_TRACE_BYTES = 8 * 1024 * 1024
NAMES = {'mcp__knowledge__get_task_handoff': 'get_task_handoff', 'mcp__knowledge__search': 'search', 'mcp__knowledge__get_evidence': 'get_evidence'}


def records(raw):
    if len(raw) > MAX_TRACE_BYTES: raise ValueError('client_trace_too_large')
    lines = raw.decode('utf-8').splitlines()
    if len(lines) > 10000: raise ValueError('client_trace_too_large')
    uses, results = {}, {}
    for line in lines:
        if not line.strip(): continue
        envelope = json.loads(line)
        if not isinstance(envelope, dict): raise ValueError('client_trace_invalid')
        message = envelope.get('message', envelope)
        if not isinstance(message, dict): continue
        content = message.get('content', [])
        if not isinstance(content, list): continue
        for block in content:
            if not isinstance(block, dict): continue
            if block.get('type') == 'tool_use' and block.get('name') in NAMES:
                identifier = block.get('id')
                if not isinstance(identifier, str) or not identifier or identifier in uses: raise ValueError('client_trace_invalid')
                uses[identifier] = (NAMES[block['name']], block.get('input'))
            elif block.get('type') == 'tool_result':
                identifier = block.get('tool_use_id')
                if not isinstance(identifier, str) or not identifier or identifier in results: raise ValueError('client_trace_invalid')
                results[identifier] = block
    return uses, results


def value(result):
    if result.get('is_error') or result.get('isError'): raise ValueError('client_tool_failed')
    content = result.get('content')
    if isinstance(content, list):
        if len(content) != 1 or content[0].get('type') != 'text': raise ValueError('client_trace_unsupported')
        content = content[0].get('text')
    if not isinstance(content, str): raise ValueError('client_trace_unsupported')
    parsed = json.loads(content)
    if not isinstance(parsed, dict): raise ValueError('client_trace_invalid')
    if parsed.get('isError'): raise ValueError('client_tool_failed')
    return parsed.get('structuredContent', parsed)


def client_receipt(raw, client, version, expected):
    """只接受配对的 tool_use/tool_result，拒绝任意最终回答中的成功声明。"""
    uses, results = records(raw)
    handoffs, searches, evidences = [], [], []
    for identifier, (name, arguments) in uses.items():
        if identifier not in results or not isinstance(arguments, dict): raise ValueError('client_tool_result_missing')
        data = value(results[identifier])
        if name == 'get_task_handoff':
            if type(arguments.get('revision')) is not int or arguments != {'task_id': expected['taskId'], 'revision': expected['taskRevision']} or data != expected: raise ValueError('client_handoff_changed')
            handoffs.append(identifier)
        elif name == 'search':
            if arguments.get('source_id') != expected['document']['sourceId']: raise ValueError('client_source_changed')
            search = SearchDTO.model_validate(data)
            if not search.hits: raise ValueError('client_search_empty')
            searches.extend(search.hits)
        else:
            evidence = EvidenceDTO.model_validate(data)
            if arguments.get('unit_id') != str(evidence.unit_id): raise ValueError('client_evidence_changed')
            evidences.append(evidence)
    if not handoffs or not searches or not evidences: raise ValueError('client_calls_missing')
    matching = []
    for evidence in evidences:
        if (str(evidence.document_id), str(evidence.source_id), evidence.document_checksum) != (expected['document']['id'], expected['document']['sourceId'], expected['document']['checksum']): raise ValueError('client_evidence_changed')
        if not any(evidence.model_dump() == {key: val for key, val in hit.model_dump().items() if key in EvidenceDTO.model_fields} for hit in searches): raise ValueError('client_evidence_changed')
        matching.append({'unitId': str(evidence.unit_id), 'contentHash': evidence.content_hash})
    return {'client': client, 'clientVersion': version, 'traceSha256': hashlib.sha256(raw).hexdigest(),
            'taskId': expected['taskId'], 'taskRevision': expected['taskRevision'], 'libraryId': expected['libraryId'],
            'handoffSha256': expected['handoffSha256'], 'document': {key: expected['document'][key] for key in ('id','sourceId','checksum')},
            'tools': ['get_task_handoff','search','get_evidence'], 'evidence': matching}


def compare_receipts(claude_raw, cursor_raw, versions, expected):
    clients = [client_receipt(raw, client, versions[client], expected) for raw, client in [(claude_raw, 'claude-code'), (cursor_raw, 'cursor')]]
    references = [{(e['unitId'], e['contentHash']) for e in client['evidence']} for client in clients]
    if not references[0].intersection(references[1]): raise ValueError('client_reference_changed')
    return {'schemaVersion':1, 'scope':'exported-client-trace', 'validationStatus':'matched', 'clientVerified':False,
            'provenanceReviewRequired':True, 'checkedAt': datetime.now(UTC).isoformat(), 'clients':clients}
