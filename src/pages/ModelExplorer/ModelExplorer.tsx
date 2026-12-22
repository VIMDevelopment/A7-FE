import React, { FC, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Image, Input, Popconfirm, Radio, Select, Spin, Table, Tabs, Tag, Upload } from "antd";
import { DeleteOutlined, InboxOutlined, LoadingOutlined } from "@ant-design/icons";
import { useQueryClient } from "react-query";
import { useProfile } from "../../auth/auth";
import { showNotification } from "../../components/ShowNotification";
import Button from "../../components/Button/Button";
import Modal from "../../components/Modal/Modal";
import {
  ExplorerReference,
  ExplorerResolution,
  explorerRunsKey,
  useCreateReference,
  useExplorerConfig,
  useExplorerRun,
  useExplorerRuns,
  ExplorerRunListItem,
  useDeleteRun,
  useStartRun,
  useStartRunWithoutReference,
} from "../../api/explorerApi";
import { canDeleteRun } from "./historyActions";
import { canRunExplorer } from "./access";
import { canStartWithoutReference, effectivePrompt, PromptSource } from "./runMode";
import RunView from "./components/RunView";
import PromptPicker from "./components/PromptPicker";
import ChainConfigurator from "./components/ChainConfigurator";
import css from "./index.module.css";

// Тестовые пресеты хранятся локально в браузере администратора.
const GROK_MODEL = "xai/grok-imagine-image";
function isOnlyGrok(chains: Array<{ enabled: boolean; steps: Array<{ model: string }> }>) {
  const active = chains.filter(({ enabled }) => enabled);
  return active.length === 1 && active[0].steps.length === 1 && active[0].steps[0].model === GROK_MODEL;
}
function gruFrame(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("Не удалось прочитать размеры фотографии.");
  }
  return width >= height
    ? { width: 1600, height: 1067, shift: 110, left: 60, top: 144, characterWidth: 620 }
    : { width: 800, height: 1200, shift: 105, left: 0, top: 215, characterWidth: 365 };
}
async function openBitmap(asset: Blob) {
  if (typeof createImageBitmap === "function") {
    return { image: await createImageBitmap(asset) };
  }
  const url = URL.createObjectURL(asset);
  try {
    const image = new window.Image();
    image.src = url;
    await image.decode();
    return { image };
  } finally { URL.revokeObjectURL(url); }
}
async function composeReferencePhoto(
  clean: Blob,
  reference: Blob,
  fileName: string,
  draw: (canvas: HTMLCanvasElement, subject: ImageBitmap | HTMLImageElement, inset: ImageBitmap | HTMLImageElement) => void
): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(clean.type)) throw new Error("Выберите JPEG, PNG или WebP.");
  const { image: subject } = await openBitmap(clean);
  try {
    const { image: inset } = await openBitmap(reference);
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, subject, inset);
      return await new Promise<File>((resolve, reject) => canvas.toBlob(blob => {
        if (!blob || blob.type !== "image/jpeg") return reject(new Error("Не удалось собрать входной JPEG."));
        resolve(new File([blob], fileName, { type: "image/jpeg" }));
      }, "image/jpeg", 0.9));
    } finally { if ("close" in inset) inset.close(); }
  } finally { if ("close" in subject) subject.close(); }
}

function getPhotoContext(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Не удалось подготовить снимок в браузере.");
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

function composeGru672(clean: Blob, reference: Blob): Promise<File> {
  return composeReferencePhoto(clean, reference, "gru-672-auto.jpg", (canvas, subject, gru) => {
    if (gru.width !== 750 || gru.height !== 1160) throw new Error("Референс №646 повреждён.");
    const frame = gruFrame(subject.width, subject.height);
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = getPhotoContext(canvas);
    const scale = Math.max(frame.width / subject.width, frame.height / subject.height);
    const w = subject.width * scale;
    const h = subject.height * scale;
    const x = Math.round((frame.width - w) / 2) + frame.shift;
    const y = Math.round((frame.height - h) / 2);
    if (x > 0) {
      const strip = Math.max(1, Math.min(32, Math.round(subject.width * 0.015)));
      ctx.drawImage(subject, 0, 0, strip, subject.height, 0, y, x + 2, h);
    }
    ctx.drawImage(subject, x, y, w, h);
    ctx.drawImage(gru, frame.left, frame.top, frame.characterWidth, gru.height * frame.characterWidth / gru.width);
  });
}

function composePua(clean: Blob, reference: Blob): Promise<File> {
  return composeReferencePhoto(clean, reference, "pua-test-auto.jpg", (canvas, subject, pua) => {
    if (pua.width !== 358 || pua.height !== 477) throw new Error("Референс Пуа повреждён.");
    const scale = Math.min(1, 2160 / Math.max(subject.width, subject.height));
    canvas.width = Math.max(1, Math.round(subject.width * scale));
    canvas.height = Math.max(1, Math.round(subject.height * scale));
    const ctx = getPhotoContext(canvas);
    ctx.drawImage(subject, 0, 0, canvas.width, canvas.height);

    const insetScale = Math.min(canvas.width / 2160, canvas.height / 1440);
    const insetWidth = pua.width * insetScale;
    const insetHeight = pua.height * insetScale;
    ctx.drawImage(pua, canvas.width - insetWidth - 39 * insetScale,
      canvas.height - insetHeight - 40 * insetScale, insetWidth, insetHeight);
  });
}

type ReferencePreset = { version: 1; prompt: string; referencePng: string };
const referencePresets = {
  gru: {
    storageId: "gru672",
    title: "Грю №672",
    description: "Грю №646 подставится автоматически из пресета этого браузера.",
    referenceLabel: "№646",
    promptDigest: "54ce7faec89aeb837e2b177253733f9f01a24a8627e51dbe1935d7ca5a392fb7",
    referenceDigest: "b004058965ea73a6f51de5c057c6383fea3f986076f1defc34a3cb63b30c0e12",
    compose: composeGru672,
  },
  pua: {
    storageId: "moana-pua",
    title: "Моана и Пуа",
    description: "Референс Пуа подставится автоматически из пресета этого браузера.",
    referenceLabel: "Пуа",
    promptDigest: "4f88e6ca21e7c53affec5384a44bf98cf9686cc89f7c1def7e92197fe17e6de0",
    referenceDigest: "3b7f383c2c8712f28d24479618c3db5916483960f8688c2dd819880e659e7605",
    compose: composePua,
  },
} as const;
type PresetKind = keyof typeof referencePresets;
const maxBytes = 1_200_000;
const storageKey = (account: string, kind: PresetKind) =>
  `wanmax.explorer.${referencePresets[kind].storageId}.v1.${account}`;

function parsePreset(input: string): ReferencePreset {
  if (input.length > maxBytes) throw new Error("Файл пресета слишком большой.");
  const value = JSON.parse(input) as Partial<ReferencePreset> | null;
  if (!value || value.version !== 1 || typeof value.prompt !== "string" ||
      typeof value.referencePng !== "string" || value.prompt.length > 4000) {
    throw new Error("Выберите файл тестового пресета.");
  }
  return { version: 1, prompt: value.prompt, referencePng: value.referencePng };
}

async function digest(data: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

async function validatePreset(preset: ReferencePreset, kind: PresetKind): Promise<Blob> {
  const settings = referencePresets[kind];
  if (await digest(new TextEncoder().encode(preset.prompt)) !== settings.promptDigest) {
    throw new Error(`Текст не совпадает с пресетом «${settings.title}».`);
  }
  const bytes = Uint8Array.from(atob(preset.referencePng), c => c.charCodeAt(0));
  if (await digest(bytes) !== settings.referenceDigest) {
    throw new Error(`Референс не совпадает с пресетом «${settings.title}».`);
  }
  return new Blob([bytes], { type: "image/png" });
}

async function importPreset(account: string, file: File, kind: PresetKind): Promise<ReferencePreset> {
  if (file.size > maxBytes) throw new Error("Файл пресета слишком большой.");
  const preset = parsePreset(await file.text());
  await validatePreset(preset, kind);
  localStorage.setItem(storageKey(account, kind), JSON.stringify(preset));
  return preset;
}

function readPreset(account: string, kind: PresetKind): ReferencePreset | null {
  try {
    const input = localStorage.getItem(storageKey(account, kind));
    return input ? parsePreset(input) : null;
  } catch { return null; }
}

const usd = (value?: number) =>
  value === undefined ? "—" : `$${value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}`;

/**
 * Model Explorer (R-11…R-16, R-19): сравнение цепочек Replicate против эталона
 * nano-banana-pro по цене и качеству. Просмотр — админ и руководители,
 * запуск платной обработки и конфигуратор — только админ (R-11.3).
 * Страница разбита на табы: Прогон / Конфигуратор цепочек / История.
 */
const ModelExplorerPage: FC = () => {
  const { data: profile } = useProfile();
  const isRunner = canRunExplorer(profile?.roles);
  const queryClient = useQueryClient();

  const { data: config, refetch: refreshConfig } = useExplorerConfig();
  const account = isRunner ? profile?.email : undefined;
  const [localPresets, setLocalPresets] = useState<{
    account: string;
    presets: Partial<Record<PresetKind, ReferencePreset | null>>;
  } | null>(null);
  const installedPresets = localPresets?.account === account ? localPresets?.presets : undefined;
  const presetChainReady = config !== undefined && isOnlyGrok(config.chains);
  const [installingPreset, setInstallingPreset] = useState(false);
  const [preparingPreset, setPreparingPreset] = useState(false);
  const startingPreset = useRef(false);
  useEffect(() => {
    setLocalPresets(account ? {
      account,
      presets: { gru: readPreset(account, "gru"), pua: readPreset(account, "pua") },
    } : null);
  }, [account]);
  const installReferencePreset = async (selected: File, user: string, kind: PresetKind) => {
    setInstallingPreset(true);
    try {
      const preset = await importPreset(user, selected, kind);
      setLocalPresets(current => ({
        account: user,
        presets: { ...(current?.account === user ? current.presets : {}), [kind]: preset },
      }));
      showNotification({ type: "success", message: `Пресет «${referencePresets[kind].title}» сохранён в этом браузере.` });
    } catch (err) {
      showNotification({ type: "error", message: err instanceof Error ? err.message : "Не удалось загрузить пресет." });
    } finally {
      setInstallingPreset(false);
    }
  };

  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  // промпт: из справочника или свой текст — свой уходит в модели дословно (R-35.4)
  const [promptSource, setPromptSource] = useState<PromptSource>("catalog");
  const [catalogPrompt, setCatalogPrompt] = useState<string | undefined>();
  const [ownPrompt, setOwnPrompt] = useState("");
  const prompt = effectivePrompt(promptSource, catalogPrompt, ownPrompt);
  const puaDraftPrompt = promptSource === "own" ? ownPrompt.trim() : "";
  const puaDraftReady = puaDraftPrompt.length > 0 && puaDraftPrompt.length <= 4000;
  const [resolution, setResolution] = useState<ExplorerResolution>("2K");
  const [reference, setReference] = useState<ExplorerReference | null>(null);
  const [referenceCached, setReferenceCached] = useState(false);
  // окно подтверждения суммы: прогон против эталона или быстрый без эталона (R-35)
  const [confirmMode, setConfirmMode] = useState<"reference" | "direct" | "pua-draft" | PresetKind | null>(null);
  const isPuaDraft = confirmMode === "pua-draft";
  const presetKind = isPuaDraft ? "pua" : confirmMode === "gru" || confirmMode === "pua" ? confirmMode : null;
  const presetToConfirm = presetKind ? referencePresets[presetKind] : null;
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"run" | "configurator" | "history">("run");
  const previewUrlRef = useRef<string | null>(null);

  const { data: runsData } = useExplorerRuns();
  // Ключ списка ["/explorer/runs"] префиксно накрывает и ключ прогона ["/explorer/runs", id]:
  // инвалидация без exact перезапрашивала сам прогон → его onSuccess снова инвалидировал
  // список → бесконечная петля запросов. Обновляем список только на переходе
  // running → завершён и строго exact.
  const prevRunStatusRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    prevRunStatusRef.current = undefined;
  }, [activeRunId]);
  const { data: runData } = useExplorerRun(activeRunId ?? undefined, {
    refetchInterval: (data) => (data?.run.status === "running" ? 3000 : false),
    onSuccess: (data) => {
      if (prevRunStatusRef.current === "running" && data.run.status !== "running") {
        void queryClient.invalidateQueries(explorerRunsKey, { exact: true });
        showNotification({
          type: data.run.status === "done" ? "success" : "info",
          message:
            data.run.status === "done"
              ? `Прогон завершён, факт ${usd(data.run.factUsd)}`
              : "Прогон завершён частично — упавшие цепочки можно перезапустить по одной",
        });
      }
      prevRunStatusRef.current = data.run.status;
    },
  });

  const createReference = useCreateReference({
    onSuccess: ({ reference: ref, cached }) => {
      setReference(ref);
      setReferenceCached(cached);
      setReferenceError(null);
      showNotification({
        type: "success",
        message: cached
          ? "Эталон найден в кэше — повторная оплата не нужна"
          : `Эталон получен, стоимость ${usd(ref.costUsd)}`,
      });
    },
    onError: (err) => {
      setReferenceError(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          "Не удалось получить эталон — попробуйте ещё раз"
      );
    },
  });

  const onRunStarted = ({ run }: { run: { id: string } }) => {
    setConfirmMode(null);
    setActiveRunId(run.id);
    setActiveTab("run");
    void queryClient.invalidateQueries(explorerRunsKey, { exact: true });
  };
  const onRunStartError = (err: unknown) =>
    showNotification({
      type: "error",
      message:
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        "Не удалось запустить прогон",
    });

  const startRun = useStartRun({ onSuccess: onRunStarted, onError: onRunStartError });
  const startRunDirect = useStartRunWithoutReference({
    onSuccess: onRunStarted,
    onError: onRunStartError,
  });
  const runStarting = startRun.isLoading || startRunDirect.isLoading || preparingPreset;
  const startPresetRun = async (
    clean: File, preset: ReferencePreset, kind: PresetKind, confirmedUsd: number, runPrompt = preset.prompt
  ) => {
    if (startingPreset.current) return;
    startingPreset.current = true;
    setPreparingPreset(true);
    try {
      const prepared = await referencePresets[kind].compose(clean, await validatePreset(preset, kind));
      const { data: latest, isError } = await refreshConfig();
      if (isError || !latest || !isOnlyGrok(latest.chains) || latest.estimateUsd !== confirmedUsd) {
        throw new Error("Цепочка или цена изменилась. Прогон не отправлен.");
      }
      await startRunDirect.mutateAsync({ photo: prepared, prompt: runPrompt, confirmEstimateUsd: confirmedUsd }).catch(() => undefined);
    } catch (err) {
      showNotification({ type: "error", message: err instanceof Error ? err.message : "Не удалось запустить пресет." });
    } finally {
      setPreparingPreset(false);
      startingPreset.current = false;
    }
  };

  const deleteRun = useDeleteRun({
    onSuccess: (_, runId) => {
      if (runId === activeRunId) setActiveRunId(null);
      void queryClient.invalidateQueries(explorerRunsKey, { exact: true });
      showNotification({ type: "success", message: "Прогон удалён из истории" });
    },
    onError: (err) =>
      showNotification({
        type: "error",
        message:
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          "Не удалось удалить прогон",
      }),
  });

  const estimate = config?.estimateUsd;
  const overLimit =
    estimate !== undefined && config !== undefined && estimate > config.limitUsd;

  const handleFile = (f: File) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = URL.createObjectURL(f);
    previewUrlRef.current = url;
    setFile(f);
    setFilePreview(url);
    setReference(null);
    return false; // antd Upload: не загружать самому
  };

  const referenceMatchesForm = Boolean(
    reference &&
      reference.prompt === prompt &&
      reference.resolution === resolution
  );
  const directRunAllowed = canStartWithoutReference({
    hasFile: Boolean(file),
    prompt,
    overLimit,
    busy: runStarting || createReference.isLoading,
  });

  const historyColumns = useMemo(
    () => [
      {
        title: "Дата",
        dataIndex: "createdAt",
        key: "createdAt",
        width: 160,
        render: (value: string) => new Date(value).toLocaleString("ru-RU"),
      },
      {
        title: "Фото",
        dataIndex: "sourceUrl",
        key: "sourceUrl",
        width: 90,
        render: (url: string) => (
          <Image src={url} alt="Исходник" className={css.historyThumb} preview={false} />
        ),
      },
      { title: "Промпт", dataIndex: "prompt", key: "prompt", ellipsis: true },
      {
        title: "Статус",
        dataIndex: "status",
        key: "status",
        width: 170,
        render: (status: string, item: { withReference?: boolean }) => (
          <>
            <Tag>{status}</Tag>
            {item.withReference === false && <Tag color="purple">без эталона</Tag>}
          </>
        ),
      },
      {
        title: "Стоимость",
        key: "cost",
        width: 140,
        render: (_: unknown, item: { estimateUsd: number; factUsd?: number }) =>
          `${usd(item.factUsd)} (оценка ${usd(item.estimateUsd)})`,
      },
      {
        title: "",
        key: "actions",
        width: 60,
        render: (_: unknown, item: ExplorerRunListItem) =>
          canDeleteRun(item, isRunner) ? (
            // клик по строке открывает прогон — кнопку от него изолируем
            <span onClick={(e) => e.stopPropagation()}>
              <Popconfirm
                title="Удалить прогон из истории?"
                description="Картинки цепочек удалятся из бакета; эталон останется в кэше."
                okText="Удалить"
                cancelText="Отмена"
                onConfirm={() => deleteRun.mutate(item.id)}
              >
                <Button size="small" aria-label="Удалить прогон">
                  <DeleteOutlined />
                </Button>
              </Popconfirm>
            </span>
          ) : null,
      },
    ],
    [isRunner, deleteRun]
  );

  const runTabContent = (
    <>
      {isRunner && (
        <div className={css.newRunCard}>
          <h2 className={css.sectionTitle}>Новый прогон</h2>
          <div className={css.newRunGrid}>
            <div className={css.uploadCol}>
              {filePreview ? (
                <div className={css.previewWrap}>
                  <img src={filePreview} alt="Исходник" className={css.previewImg} />
                  {createReference.isLoading && (
                    <div className={css.previewOverlay}>
                      <Spin indicator={<LoadingOutlined spin style={{ fontSize: 42 }} />} />
                      <span>Обрабатываем эталон (nano-banana-pro)…</span>
                    </div>
                  )}
                  <Button
                    disabled={createReference.isLoading || runStarting}
                    onClick={() => { setFile(null); setFilePreview(null); setReference(null); setReferenceError(null); }}
                  >
                    Заменить фото
                  </Button>
                </div>
              ) : (
                <Upload.Dragger
                  accept="image/*"
                  showUploadList={false}
                  beforeUpload={handleFile}
                  className={css.dragger}
                >
                  <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                  <p>Перетащите исходное фото или нажмите для выбора</p>
                </Upload.Dragger>
              )}
            </div>
            <div className={css.formCol}>
              <label className={css.label}>
                Промпт (один на прогон): из общего справочника — как в модалке улучшения — или свой текст
              </label>
              <Radio.Group
                value={promptSource}
                onChange={(e) => setPromptSource(e.target.value as PromptSource)}
                disabled={createReference.isLoading || runStarting}
                optionType="button"
                options={[
                  { value: "catalog", label: "Из справочника" },
                  { value: "own", label: "Свой текст" },
                ]}
              />
              {/* справочник держим смонтированным: при возврате к нему выбор не теряется */}
              <div style={{ display: promptSource === "catalog" ? undefined : "none" }}>
                <PromptPicker
                  disabled={createReference.isLoading || runStarting}
                  onPromptBodyChange={setCatalogPrompt}
                />
              </div>
              {promptSource === "own" && (
                <Input.TextArea
                  value={ownPrompt}
                  onChange={(e) => setOwnPrompt(e.target.value)}
                  autoSize={{ minRows: 5, maxRows: 14 }}
                  placeholder="Вставьте текст промпта — уйдёт в модели дословно, без справочника и перевода"
                  disabled={createReference.isLoading || runStarting}
                />
              )}
              <label className={css.label}>Разрешение эталона (на цепочки не влияет — у их шагов своё)</label>
              <Select
                value={resolution}
                onChange={(value: ExplorerResolution) => setResolution(value)}
                options={[
                  { value: "2K", label: `2К — эталон ${usd(config?.reference.priceUsd["2K"])}` },
                  { value: "4K", label: `4К — эталон ${usd(config?.reference.priceUsd["4K"])}` },
                ]}
                className={css.resolutionSelect}
              />

              <div className={css.actionsRow}>
                <Button
                  disabled={!file || !prompt || createReference.isLoading}
                  onClick={() =>
                    file &&
                    createReference.mutate({ photo: file, prompt, resolution })
                  }
                >
                  {createReference.isLoading
                    ? "Обрабатываем эталон…"
                    : `1. Получить эталон (${usd(config?.reference.priceUsd[resolution])})`}
                </Button>
                <Button
                  disabled={!referenceMatchesForm || runStarting || overLimit}
                  onClick={() => setConfirmMode("reference")}
                >
                  {`2. Прогнать цепочки (~${usd(estimate)})`}
                </Button>
                <Button disabled={!directRunAllowed} onClick={() => setConfirmMode("direct")}>
                  {`Прогнать без эталона (~${usd(estimate)})`}
                </Button>
              </div>
              {account && (["gru", "pua"] as const).map(kind => {
                const preset = referencePresets[kind];
                const canRunPreset = !!file && presetChainReady && !overLimit && !runStarting && !createReference.isLoading;
                return (
                  <section key={kind} aria-label={`Тестовый пресет ${preset.title}`}>
                    <label className={css.label}>{`Тестовый пресет ${preset.title}`}</label>
                    {installedPresets?.[kind] ? (
                      <>
                        <Alert type={presetChainReady ? "info" : "warning"} showIcon
                          message={presetChainReady
                            ? preset.description
                            : "Для тестового пресета нужен единственный шаг Grok Imagine без увеличения."}
                          description="Загружайте чистое фото ребёнка."
                        />
                        <Button disabled={!canRunPreset}
                          onClick={() => setConfirmMode(kind)}>
                          {`Прогнать ${kind === "gru" ? "№672" : "с Пуа"} на Grok (~${usd(estimate)})`}
                        </Button>
                        {kind === "pua" && promptSource === "own" && (
                          <Button disabled={!canRunPreset || !puaDraftReady} onClick={() => setConfirmMode("pua-draft")}>
                            {`Прогнать с Пуа и своим текстом (~${usd(estimate)})`}
                          </Button>
                        )}
                      </>
                    ) : (
                      <label>
                        {`Импортировать файл пресета ${preset.title}`}
                        <input type="file" accept=".json,application/json" disabled={installingPreset || runStarting}
                          onChange={(e) => {
                            const selected = e.currentTarget.files?.[0];
                            e.currentTarget.value = "";
                            if (selected) void installReferencePreset(selected, account, kind);
                          }}
                        />
                      </label>
                    )}
                  </section>
                );
              })}
              {referenceError && (
                <Alert
                  type="error"
                  message={referenceError}
                  showIcon
                  action={
                    <Button
                      size="small"
                      disabled={!file || !prompt || createReference.isLoading}
                      onClick={() =>
                        file &&
                        createReference.mutate({ photo: file, prompt, resolution })
                      }
                    >
                      Повторить
                    </Button>
                  }
                />
              )}
              {overLimit && (
                <Alert
                  type="error"
                  message={`Оценка прогона ${usd(estimate)} выше лимита ${usd(config?.limitUsd)} — выключите часть цепочек в конфигураторе`}
                  showIcon
                />
              )}
            </div>
          </div>

          {reference && (
            <div className={css.referenceRow}>
              <div className={css.referenceCell}>
                <Image src={reference.sourceUrl} alt="Исходник" className={css.referenceThumb} />
                <div className={css.stepCaption}>исходник</div>
              </div>
              <div className={css.referenceCell}>
                <Image src={reference.resultUrl} alt="Эталон" className={css.referenceThumb} />
                <div className={css.stepCaption}>
                  эталон · {referenceCached ? "из кэша (без оплаты)" : usd(reference.costUsd)}
                  {" · "}
                  <button
                    type="button"
                    className={css.linkButton}
                    onClick={() =>
                      file &&
                      createReference.mutate({
                        photo: file,
                        prompt,
                        resolution,
                        force: true,
                      })
                    }
                  >
                    перегенерировать (платно)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {runData?.run && (
        <div className={css.section}>
          <RunView run={runData.run} canRun={isRunner} />
        </div>
      )}
      {!runData?.run && !isRunner && (
        <div className={css.pageSubtitle}>Выберите прогон во вкладке «История».</div>
      )}
    </>
  );

  const configuratorTabContent = config ? (
    <ChainConfigurator
      chains={config.chains}
      models={config.models}
      canEdit={isRunner}
    />
  ) : null;

  const historyTabContent = (
    <Table
      rowKey="id"
      columns={historyColumns}
      dataSource={runsData?.runs ?? []}
      pagination={{ pageSize: 10 }}
      size="small"
      onRow={(item) => ({
        onClick: () => {
          setActiveRunId(item.id);
          setActiveTab("run");
        },
        className: css.historyRow,
      })}
    />
  );

  return (
    <div className={css.page}>
      <h1 className={css.pageTitle}>Model Explorer</h1>
      <div className={css.pageSubtitle}>
        Сравнение цепочек Replicate против эталона {config?.reference.model ?? "…"} по
        цене и качеству. Лимит одного прогона — {config ? usd(config.limitUsd) : "…"}.
      </div>

      {!isRunner && (
        <Alert
          className={css.readOnlyBanner}
          type="info"
          message="Режим просмотра: запускать обработку может только админ. История и результаты доступны."
          showIcon
        />
      )}

      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as typeof activeTab)}
        items={[
          { key: "run", label: "Прогон", children: runTabContent },
          { key: "configurator", label: "Конфигуратор цепочек", children: configuratorTabContent },
          {
            key: "history",
            label: `История (${runsData?.runs.length ?? 0})`,
            children: historyTabContent,
          },
        ]}
      />

      <Modal
        title={
          isPuaDraft ? "Подтверждение теста Пуа со своим текстом"
            : presetToConfirm ? `Подтверждение теста «${presetToConfirm.title}»`
            : confirmMode === "direct" ? "Подтверждение платного прогона без эталона"
            : "Подтверждение платного прогона"
        }
        open={confirmMode !== null}
        onOk={() => {
          if (estimate === undefined) return;
          if (presetKind) {
            const preset = installedPresets?.[presetKind];
            if (file && preset && presetChainReady && (!isPuaDraft || puaDraftReady)) {
              void startPresetRun(file, preset, presetKind, estimate, isPuaDraft ? puaDraftPrompt : preset.prompt);
            }
          } else if (confirmMode === "direct") {
            if (file) startRunDirect.mutate({ photo: file, prompt, confirmEstimateUsd: estimate });
          } else if (reference) {
            startRun.mutate({ referenceId: reference.id, confirmEstimateUsd: estimate });
          }
        }}
        onCancel={() => setConfirmMode(null)}
        okButtonName={`Запустить за ${usd(estimate)}`}
        cancelButtonName="Отмена"
        isLoading={runStarting}
      >
        <p>
          Будут прогнаны включённые цепочки набора (
          {config?.chains.filter((c) => c.enabled).length ?? "…"} шт.) — разрешение у
          каждого шага своё, из конфигуратора. Расчётная стоимость — <b>{usd(estimate)}</b>{" "}
          (лимит {usd(config?.limitUsd)}).{" "}
          {presetToConfirm
            ? `В Grok уйдут ${isPuaDraft ? "текст из поля «Свой текст»" : "текст пресета"} и фото с автоматически добавленным референсом ${presetToConfirm.referenceLabel}. Эталон и увеличение не запускаются.`
            : confirmMode === "direct"
              ? `Эталон ${config?.reference.model ?? "nano-banana-pro"} не запрашивается — результаты сравниваются с исходником.`
            : "Эталон уже оплачен и повторно не тарифицируется."}
        </p>
        <ul className={css.confirmList}>
          {config?.chains
            .filter((chain) => chain.enabled)
            .map((chain) => (
              <li key={chain.id}>
                {chain.title} — {usd(chain.estimateUsd)}
              </li>
            ))}
        </ul>
      </Modal>
    </div>
  );
};

export default ModelExplorerPage;
