// Skills 管理面板 —— 嵌入 Settings 的一个 Tab
// 展示所有 Skill；可以新建、编辑、删除、启用/禁用

import { useState } from "react";
import type { Skill } from "../lib/skills";
import { newSkillId } from "../lib/skills";

interface Props {
  skills: Skill[];
  onChange: (skills: Skill[]) => void;
}

function emptySkill(): Skill {
  return {
    id: newSkillId(),
    name: "",
    description: "",
    triggers: { keywords: [], urlPatterns: [], semantic: "" },
    instructions: "",
    requiredTools: [],
    createdBy: "user",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    enabled: true,
  };
}

export function SkillsPanel({ skills, onChange }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Skill | null>(null);

  const startNew = () => {
    const s = emptySkill();
    setDraft(s);
    setEditingId(s.id);
  };

  const startEdit = (skill: Skill) => {
    setDraft({ ...skill });
    setEditingId(skill.id);
  };

  const cancelEdit = () => {
    setDraft(null);
    setEditingId(null);
  };

  const saveEdit = () => {
    if (!draft || !draft.name.trim()) return;
    const existing = skills.find((s) => s.id === draft.id);
    if (existing) {
      onChange(skills.map((s) => (s.id === draft.id ? { ...draft, updatedAt: Date.now() } : s)));
    } else {
      onChange([...skills, { ...draft, createdAt: Date.now(), updatedAt: Date.now() }]);
    }
    cancelEdit();
  };

  const deleteById = (id: string) => {
    onChange(skills.filter((s) => s.id !== id));
    if (editingId === id) cancelEdit();
  };

  const toggleEnabled = (id: string) => {
    onChange(skills.map((s) => (s.id === id ? { ...s, enabled: !s.enabled, updatedAt: Date.now() } : s)));
  };

  // ─── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="cedar-settings-panel" style={{ display: "flex", gap: 16, height: "100%" }}>
      {/* 左侧列表 */}
      <div style={{ width: 220, flexShrink: 0, overflowY: "auto" }}>
        <button type="button" className="cedar-btn-primary" style={{ width: "100%", marginBottom: 12 }} onClick={startNew}>
          + New Skill
        </button>
        {skills.length === 0 && (
          <p style={{ color: "var(--cedar-text-muted)", fontSize: 13 }}>
            No skills yet. Create one or let AI build one for you in chat.
          </p>
        )}
        {skills.map((s) => (
          <div
            key={s.id}
            onClick={() => startEdit(s)}
            style={{
              padding: "8px 10px",
              borderRadius: 6,
              cursor: "pointer",
              background: editingId === s.id ? "var(--cedar-bg-active, rgba(0,0,0,0.06))" : "transparent",
              marginBottom: 4,
              opacity: s.enabled ? 1 : 0.5,
            }}
          >
            <div style={{ fontWeight: 500, fontSize: 13 }}>{s.name || "(unnamed)"}</div>
            <div style={{ fontSize: 11, color: "var(--cedar-text-muted)" }}>
              {s.triggers.keywords.slice(0, 3).join(", ") || "no triggers"}
              {s.createdBy === "ai-builder" ? " · AI" : ""}
            </div>
          </div>
        ))}
      </div>

      {/* 右侧编辑 */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {!draft ? (
          <div style={{ color: "var(--cedar-text-muted)", paddingTop: 40, textAlign: "center" }}>
            Select a skill to edit, or create a new one.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label className="cedar-field">
              <span className="cedar-field-label">Name</span>
              <input
                type="text"
                className="cedar-input"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. bilibili-summary"
              />
            </label>

            <label className="cedar-field">
              <span className="cedar-field-label">Description</span>
              <input
                type="text"
                className="cedar-input"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="One-line description for the user"
              />
            </label>

            <label className="cedar-field">
              <span className="cedar-field-label">Trigger Keywords</span>
              <input
                type="text"
                className="cedar-input"
                value={draft.triggers.keywords.join(", ")}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    triggers: {
                      ...draft.triggers,
                      keywords: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                    },
                  })
                }
                placeholder="comma separated: B站, bilibili, 视频总结"
              />
              <div className="cedar-field-hint">
                Message contains any keyword → skill activates
              </div>
            </label>

            <label className="cedar-field">
              <span className="cedar-field-label">URL Patterns (optional)</span>
              <input
                type="text"
                className="cedar-input"
                value={(draft.triggers.urlPatterns || []).join(", ")}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    triggers: {
                      ...draft.triggers,
                      urlPatterns: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                    },
                  })
                }
                placeholder="e.g. bilibili.com/video/*, youtube.com/watch*"
              />
              <div className="cedar-field-hint">
                * matches any non-space chars
              </div>
            </label>

            <label className="cedar-field">
              <span className="cedar-field-label">Semantic Trigger (optional)</span>
              <input
                type="text"
                className="cedar-input"
                value={draft.triggers.semantic || ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    triggers: { ...draft.triggers, semantic: e.target.value },
                  })
                }
                placeholder="Describe when to use this skill (for future AI matching)"
              />
            </label>

            <label className="cedar-field">
              <span className="cedar-field-label">Instructions (injected into system prompt)</span>
              <textarea
                className="cedar-textarea"
                rows={10}
                value={draft.instructions}
                onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                placeholder={"You are a bilibili video summarizer...\n\nSteps:\n1. Use tavily_extract to get the page\n2. Extract subtitles\n3. Summarize in bullet points"}
              />
            </label>

            <label className="cedar-field">
              <span className="cedar-field-label">Required Tools (optional)</span>
              <input
                type="text"
                className="cedar-input"
                value={(draft.requiredTools || []).join(", ")}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    requiredTools: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                  })
                }
                placeholder="e.g. tavily_extract, tavily_search"
              />
              <div className="cedar-field-hint">
                If listed tools are not available, skill won't activate
              </div>
            </label>

            {/* Actions */}
            <div style={{ display: "flex", gap: 8, paddingTop: 8 }}>
              <button type="button" className="cedar-btn-primary" onClick={saveEdit}>
                Save
              </button>
              <button type="button" className="cedar-btn-secondary" onClick={cancelEdit}>
                Cancel
              </button>
              <button
                type="button"
                className="cedar-btn-secondary"
                onClick={() => toggleEnabled(draft.id)}
              >
                {draft.enabled ? "Disable" : "Enable"}
              </button>
              {skills.find((s) => s.id === draft.id) && (
                <button
                  type="button"
                  className="cedar-btn-danger"
                  style={{ marginLeft: "auto" }}
                  onClick={() => deleteById(draft.id)}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
