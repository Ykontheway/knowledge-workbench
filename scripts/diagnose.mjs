import { runtimeDiagnosis } from "./runtime.mjs";
const result = runtimeDiagnosis();
console.log(JSON.stringify(result.report ?? { status: "blocked", error: "runtime_unavailable", instruction: "按 README 安装 Python 依赖并设置 KNOWLEDGE_PYTHON，或指定打包小样 KNOWLEDGE_RUNTIME。" }));
if (!result.passed) process.exitCode = 1;
