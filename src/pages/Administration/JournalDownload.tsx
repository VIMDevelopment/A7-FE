import React, { useState } from "react";
import { Input, Select } from "antd";
import Button from "../../components/Button/Button";
import { defaultApiAxiosParams } from "../../api/helpers";
import { showNotification } from "../../components/ShowNotification";
import { downloadJournal, type JournalKind } from "./journalDownload";

type Props = {
  projects: Array<{ id?: string; name?: string }>;
};

const JournalDownload = ({ projects }: Props) => {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [projectId, setProjectId] = useState<string>();
  const [loading, setLoading] = useState<JournalKind | null>(null);

  const branches = projects
    .filter((project): project is { id: string; name?: string } => !!project.id)
    .map((project) => ({ value: project.id, label: project.name ?? project.id }));

  const handle = async (kind: JournalKind) => {
    setLoading(kind);
    try {
      await downloadJournal(kind, { from, to, projectId }, defaultApiAxiosParams);
    } catch {
      showNotification({ type: "error", message: "Не удалось выгрузить журнал" });
    } finally {
      setLoading(null);
    }
  };

  return (
    <div style={{ margin: "12px 0" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <span>Журнал (CSV): с</span>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 170 }} />
        <span>по</span>
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 170 }} />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Все филиалы"
          value={projectId}
          onChange={(value?: string) => setProjectId(value || undefined)}
          options={branches}
          virtual={false}
          style={{ width: 240 }}
        />
        <Button onClick={() => void handle("deletion")} showSpinner={loading === "deletion"} disabled={!!loading}>
          Записи об удалении
        </Button>
        <Button onClick={() => void handle("action")} showSpinner={loading === "action"} disabled={!!loading}>
          Журнал действий
        </Button>
      </div>
      <div style={{ marginTop: 4, opacity: 0.7 }}>Записи об удалении — облака и всех точек, журнал действий — облака.</div>
    </div>
  );
};

export default JournalDownload;
