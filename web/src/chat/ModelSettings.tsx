import { useEffect, useState } from "react";
import type { ModelProfile } from "./contracts";
export const chatButton =
  "rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
export const chatInput =
  "w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm";
const endpoints = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};
export function ModelSettings({
  models,
  disabled,
  sample,
  save,
}: {
  models: ModelProfile[];
  disabled: boolean;
  sample: boolean;
  save: (
    models: ModelProfile[],
    secrets: Record<string, string>,
  ) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ModelProfile[]>(models),
    [keys, setKeys] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setDraft(models);
    setKeys({});
  }, [models]);
  const locked = disabled || saving || sample;
  function update(id: string, patch: Partial<ModelProfile>) {
    setDraft((value) =>
      value.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  }
  function move(index: number, step: number) {
    setDraft((value) => {
      const result = [...value],
        target = index + step;
      if (target >= 0 && target < result.length)
        [result[index], result[target]] = [result[target]!, result[index]!];
      return result;
    });
  }
  async function submit() {
    setSaving(true);
    setError("");
    try {
      await save(draft, keys);
      setKeys({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "chat_config_failed");
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="rounded-2xl border border-stone-200 bg-white p-5">
      <summary className="cursor-pointer font-semibold text-primary">
        模型接入与路由顺序 · {models.length} 个配置
      </summary>
      <p className="mt-3 text-sm leading-6 text-stone-600">
        填写服务地址和模型名称。OpenAI 兼容服务使用以 /v1 结尾的地址；Ollama
        可用 http://127.0.0.1:11434/v1。上移配置可提高同类别的优先级。
      </p>
      <p className="mt-2 text-sm leading-6 text-stone-600">
        密钥可从本机环境变量读取，也可仅为本次服务输入。输入的密钥只保存在服务内存，停止服务后需重新输入；JSON
        导出和备份包含配置，不包含密钥。
      </p>
      {sample && (
        <p className="mt-2 text-sm text-amber-800">
          公开预览展示配置结构，不接收密钥或调用模型。
        </p>
      )}
      <div className="mt-4 space-y-4">
        {draft.map((p, index) => (
          <fieldset
            key={p.id}
            disabled={locked}
            className="space-y-3 rounded-xl border border-stone-200 p-4"
          >
            <legend className="px-2 text-sm font-semibold">
              {index + 1}. {p.label}{" "}
              <span className="font-normal text-stone-500">
                {p.credentialsReady ? "凭据已就绪" : "需检查凭据或本地服务"}
              </span>
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                显示名称
                <input
                  className={chatInput}
                  value={p.label}
                  maxLength={100}
                  onChange={(e) => update(p.id, { label: e.target.value })}
                />
              </label>
              <label className="text-sm">
                API 类型
                <select
                  className={chatInput}
                  value={p.provider}
                  onChange={(e) => {
                    const provider = e.target.value as ModelProfile["provider"];
                    update(p.id, { provider, baseUrl: endpoints[provider] });
                  }}
                >
                  <option value="openai">OpenAI 兼容</option>
                  <option value="anthropic">Anthropic Messages</option>
                  <option value="gemini">Gemini generateContent</option>
                </select>
              </label>
              <label className="text-sm">
                服务基础地址
                <input
                  className={chatInput}
                  value={p.baseUrl}
                  onChange={(e) => update(p.id, { baseUrl: e.target.value })}
                />
              </label>
              <label className="text-sm">
                模型名称
                <input
                  className={chatInput}
                  value={p.model}
                  placeholder="填写服务提供的模型 ID"
                  maxLength={200}
                  onChange={(e) => update(p.id, { model: e.target.value })}
                />
              </label>
              <label className="text-sm">
                密钥环境变量名
                <input
                  className={chatInput}
                  value={p.keyEnv}
                  placeholder="例如 OPENAI_API_KEY"
                  onChange={(e) => update(p.id, { keyEnv: e.target.value })}
                />
              </label>
              <label className="text-sm">
                本次服务密钥
                <input
                  className={chatInput}
                  type="password"
                  autoComplete="off"
                  value={keys[p.id] ?? ""}
                  placeholder="留空保留现有凭据"
                  onChange={(e) =>
                    setKeys((v) => ({ ...v, [p.id]: e.target.value }))
                  }
                />
              </label>
              <label className="text-sm">
                输入字符上限
                <input
                  type="number"
                  className={chatInput}
                  min={1000}
                  max={1000000}
                  value={p.maxInputChars}
                  onChange={(e) =>
                    update(p.id, { maxInputChars: Number(e.target.value) })
                  }
                />
              </label>
              <label className="text-sm">
                输出 token 上限
                <input
                  type="number"
                  className={chatInput}
                  min={1}
                  max={32000}
                  value={p.maxOutputTokens}
                  onChange={(e) =>
                    update(p.id, { maxOutputTokens: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              {[
                ["general", "通用"],
                ["code", "编程"],
                ["reasoning", "推理"],
                ["translation", "翻译"],
              ].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.categories.includes(value!)}
                    onChange={(e) =>
                      update(p.id, {
                        categories: e.target.checked
                          ? [...p.categories, value!]
                          : p.categories.filter((c) => c !== value),
                      })
                    }
                  />
                  {label}
                </label>
              ))}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.enabled}
                  onChange={(e) => update(p.id, { enabled: e.target.checked })}
                />
                启用
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={chatButton}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                上移
              </button>
              <button
                type="button"
                className={chatButton}
                disabled={index === draft.length - 1}
                onClick={() => move(index, 1)}
              >
                下移
              </button>
              <button
                type="button"
                className={chatButton}
                onClick={() => {
                  setDraft((v) => v.filter((x) => x.id !== p.id));
                  setKeys((v) => {
                    const copy = { ...v };
                    delete copy[p.id];
                    return copy;
                  });
                }}
              >
                移除配置
              </button>
              <button
                type="button"
                className={chatButton}
                onClick={() => setKeys((v) => ({ ...v, [p.id]: "" }))}
              >
                清除本次密钥
              </button>
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          className={chatButton}
          disabled={locked || draft.length >= 20}
          onClick={() =>
            setDraft((v) => [
              ...v,
              {
                id: `model-${crypto.randomUUID().slice(0, 8)}`,
                label: "新模型",
                provider: "openai",
                baseUrl: endpoints.openai,
                model: "",
                keyEnv: "",
                categories: ["general"],
                maxInputChars: 32000,
                maxOutputTokens: 2048,
                enabled: true,
              },
            ])
          }
        >
          添加模型
        </button>
        <button
          type="button"
          className={chatButton}
          disabled={locked}
          onClick={() => void submit()}
        >
          {saving ? "保存中…" : "保存模型配置"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-800">
          保存失败：{error}
        </p>
      )}
    </details>
  );
}
