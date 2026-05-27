// Skills 系统 —— 数据模型 + localStorage CRUD
// 与 storage.ts 模式保持一致：JSON 序列化到 localStorage

const SKILLS_KEY = "cedar-chat.skills";

// ─── Builder tool names (公开常量，App 端会用) ──────────────────────────────

export const CREATE_SKILL_TOOL_NAME = "create_skill";
export const UPDATE_SKILL_TOOL_NAME = "update_skill";
export const DELETE_SKILL_TOOL_NAME = "delete_skill";
export const LIST_SKILLS_TOOL_NAME = "list_skills";

export const BUILDER_TOOL_NAMES: string[] = [
  CREATE_SKILL_TOOL_NAME,
  UPDATE_SKILL_TOOL_NAME,
  DELETE_SKILL_TOOL_NAME,
  LIST_SKILLS_TOOL_NAME,
];

// ─── Types ──────────────────────────────────────────────────────────────────

export interface SkillTriggers {
  /** 关键词列表（小写匹配） */
  keywords: string[];
  /** URL 模式列表，如 "bilibili.com/video/*" */
  urlPatterns?: string[];
  /** 语义描述：什么场景使用这个 skill（给 AI 激活判断用） */
  semantic?: string;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  triggers: SkillTriggers;
  /** Markdown 格式，命中时注入 system prompt */
  instructions: string;
  /** 声明依赖的 MCP tool 名称（激活时可校验） */
  requiredTools?: string[];
  createdBy: "user" | "ai-builder";
  createdAt: number;
  updatedAt: number;
  enabled: boolean;
}

// ─── ID 生成 ─────────────────────────────────────────────────────────────────

export function newSkillId(): string {
  return "sk_" + Math.random().toString(36).slice(2, 10);
}

// ─── CRUD ───────────────────────────────────────────────────────────────────

export function loadSkills(): Skill[] {
  try {
    const raw = localStorage.getItem(SKILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSkills(skills: Skill[]): void {
  try {
    localStorage.setItem(SKILLS_KEY, JSON.stringify(skills));
  } catch (error) {
    console.warn("Could not save skills.", error);
  }
}

export function createSkill(partial: Omit<Skill, "id" | "createdAt" | "updatedAt">): Skill {
  const now = Date.now();
  return {
    id: newSkillId(),
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export function updateSkill(skills: Skill[], id: string, updates: Partial<Skill>): Skill[] {
  return skills.map((s) =>
    s.id === id ? { ...s, ...updates, updatedAt: Date.now() } : s,
  );
}

export function deleteSkill(skills: Skill[], id: string): Skill[] {
  return skills.filter((s) => s.id !== id);
}

// ─── Matching ───────────────────────────────────────────────────────────────

/**
 * 给定用户消息文本，返回所有命中的、已启用的 Skill（按优先级排序）。
 * 匹配策略（朴素但高效）：
 *   1. keyword 命中：消息小写包含任意一个 keyword
 *   2. urlPattern 命中：消息中包含匹配的 URL 模式
 *
 * 未来可扩展 semantic embedding 匹配。
 */
export function matchSkills(skills: Skill[], userMessage: string): Skill[] {
  const msgLower = userMessage.toLowerCase();

  return skills.filter((skill) => {
    if (!skill.enabled) return false;

    // keyword match
    if (skill.triggers.keywords.length > 0) {
      const hasKeyword = skill.triggers.keywords.some(
        (kw) => kw && msgLower.includes(kw.toLowerCase()),
      );
      if (hasKeyword) return true;
    }

    // URL pattern match (simple wildcard → regex)
    if (skill.triggers.urlPatterns && skill.triggers.urlPatterns.length > 0) {
      for (const pattern of skill.triggers.urlPatterns) {
        if (!pattern) continue;
        const regex = urlPatternToRegex(pattern);
        if (regex.test(userMessage)) return true;
      }
    }

    return false;
  });
}

/**
 * 把简单的 URL 模式（如 "bilibili.com/video/*"）转成正则。
 * '*' 匹配任意非空白字符序列。
 */
function urlPatternToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&") // 转义所有特殊字符
    .replace(/\\\*/g, "\\S+"); // 把转义后的 \* 还原为 \S+
  return new RegExp(escaped, "i");
}

// ─── System Prompt Injection ────────────────────────────────────────────────

/**
 * 把命中的 Skills 格式化成注入 system prompt 的文本段。
 */
export function buildSkillPromptSection(matchedSkills: Skill[]): string {
  if (matchedSkills.length === 0) return "";

  const sections = matchedSkills.map(
    (s) =>
      `### Skill: ${s.name}\n${s.description ? `> ${s.description}\n\n` : ""}${s.instructions}`,
  );

  return `\n\n## Active Skills\n\nThe following skills have been activated based on the user's message. Follow their instructions.\n\n${sections.join("\n\n---\n\n")}`;
}

// ─── Builder Skill (始终注入到 system prompt) ───────────────────────────────

/**
 * Builder Skill —— 让 AI 知道它有能力帮用户管理 skills。
 * 永远拼接到 system prompt，让模型在用户表达"建一个 skill / 改一下那个 skill"
 * 这类意图时自然调用 create_skill / update_skill / delete_skill / list_skills。
 */
export const BUILDER_SKILL_PROMPT = `

## Skill Builder (always available)

You can help the user create, update, delete, or list **Cedar Chat Skills** through chat.
A Skill is a reusable instruction set that automatically activates when the user's message contains certain triggers (keywords / URL patterns).

### When to use the builder tools

Use the builder tools when the user expresses intent like:
- "Create a skill that ..."
- "Make me a skill for ..."
- "Add a skill so when I send a B站 link, you ..."
- "Update the bilibili-summary skill"
- "Delete the X skill"
- "What skills do I have?"

### Workflow for creating a skill

1. **Clarify with the user first.** Ask short questions to confirm: trigger scenario, expected input, expected output, which tools (if any) the skill should rely on.
2. **If you need research** (an unfamiliar API, a website's structure, an existing code pattern), use the available MCP tools (such as web search or GitHub fetch) before drafting.
3. **Show the draft to the user** as a short summary, not the JSON, and ask "OK to save?" before calling create_skill.
4. **Call create_skill** only after the user confirms.

### Field tips

- \`name\`: kebab-case, short, English, e.g. \`bilibili-summary\`.
- \`description\`: one short sentence shown to the user.
- \`triggers.keywords\`: lowercase words/phrases that match a substring of the user message. Include both Chinese and English when relevant.
- \`triggers.urlPatterns\` (optional): wildcards like \`bilibili.com/video/*\`.
- \`triggers.semantic\` (optional): one sentence describing when this skill should run.
- \`instructions\`: clear, imperative steps. This text gets injected into your future system prompt when the skill activates.
- \`requiredTools\` (optional): names of MCP tools the skill depends on.

### Update / delete

- For \`update_skill\`, pass only the fields that change. Use \`list_skills\` first if you don't know the skill id.
- For \`delete_skill\`, always confirm with the user before calling.
`;

// ─── Builder tools: JSON-schema tool definitions ────────────────────────────

const SKILL_TRIGGERS_SCHEMA = {
  type: "object",
  properties: {
    keywords: {
      type: "array",
      items: { type: "string" },
      description: "Lowercase substrings to match in the user's message.",
    },
    urlPatterns: {
      type: "array",
      items: { type: "string" },
      description: "Optional URL wildcard patterns, e.g. bilibili.com/video/*",
    },
    semantic: {
      type: "string",
      description: "Optional one-sentence description of when this skill should activate.",
    },
  },
  required: ["keywords"],
};

export const CREATE_SKILL_TOOL = {
  type: "function" as const,
  function: {
    name: CREATE_SKILL_TOOL_NAME,
    description:
      "Create a new Cedar Chat Skill that will be stored in the user's browser and auto-activate based on triggers. Always confirm with the user before calling.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "kebab-case short name, e.g. bilibili-summary" },
        description: { type: "string", description: "One-sentence description shown to the user." },
        triggers: SKILL_TRIGGERS_SCHEMA,
        instructions: {
          type: "string",
          description: "Markdown instructions injected into system prompt when the skill activates.",
        },
        requiredTools: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of MCP tool names this skill depends on.",
        },
      },
      required: ["name", "description", "triggers", "instructions"],
    },
  },
};

export const UPDATE_SKILL_TOOL = {
  type: "function" as const,
  function: {
    name: UPDATE_SKILL_TOOL_NAME,
    description:
      "Update fields of an existing skill. Only provided fields are changed. Use list_skills first to find the id.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "Skill id to update." },
        name: { type: "string" },
        description: { type: "string" },
        triggers: SKILL_TRIGGERS_SCHEMA,
        instructions: { type: "string" },
        requiredTools: { type: "array", items: { type: "string" } },
        enabled: { type: "boolean" },
      },
      required: ["id"],
    },
  },
};

export const DELETE_SKILL_TOOL = {
  type: "function" as const,
  function: {
    name: DELETE_SKILL_TOOL_NAME,
    description:
      "Delete a skill by id. Always confirm with the user before calling.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "Skill id to delete." },
      },
      required: ["id"],
    },
  },
};

export const LIST_SKILLS_TOOL = {
  type: "function" as const,
  function: {
    name: LIST_SKILLS_TOOL_NAME,
    description:
      "List all stored skills with their ids, names, descriptions, triggers, and enabled state.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
};

export const BUILDER_TOOLS = [
  CREATE_SKILL_TOOL,
  UPDATE_SKILL_TOOL,
  DELETE_SKILL_TOOL,
  LIST_SKILLS_TOOL,
];

// ─── Builder tool dispatcher ────────────────────────────────────────────────

export interface BuilderToolResult {
  ok: boolean;
  message: string;
  /** 如果工具修改了 skills 列表，这里返回新数组（caller 负责 setState 持久化） */
  nextSkills?: Skill[];
}

/**
 * 在前端本地执行一个 builder tool。
 * @param toolName  CREATE/UPDATE/DELETE/LIST_SKILL_TOOL_NAME 之一
 * @param rawArgs   模型传来的 JSON string 或已解析对象
 * @param skills    当前 skills 数组
 */
export function runBuilderTool(
  toolName: string,
  rawArgs: unknown,
  skills: Skill[],
): BuilderToolResult {
  let args: Record<string, unknown> = {};
  if (typeof rawArgs === "string" && rawArgs.trim()) {
    try {
      args = JSON.parse(rawArgs);
    } catch (e) {
      return {
        ok: false,
        message: `Invalid JSON arguments: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
  } else if (rawArgs && typeof rawArgs === "object") {
    args = rawArgs as Record<string, unknown>;
  }

  switch (toolName) {
    case CREATE_SKILL_TOOL_NAME:
      return runCreateSkill(args, skills);
    case UPDATE_SKILL_TOOL_NAME:
      return runUpdateSkill(args, skills);
    case DELETE_SKILL_TOOL_NAME:
      return runDeleteSkill(args, skills);
    case LIST_SKILLS_TOOL_NAME:
      return runListSkills(skills);
    default:
      return { ok: false, message: `Unknown builder tool: ${toolName}` };
  }
}

function runCreateSkill(
  args: Record<string, unknown>,
  skills: Skill[],
): BuilderToolResult {
  const name = typeof args.name === "string" ? args.name.trim() : "";
  const description =
    typeof args.description === "string" ? args.description.trim() : "";
  const instructions =
    typeof args.instructions === "string" ? args.instructions.trim() : "";
  if (!name || !instructions) {
    return { ok: false, message: "create_skill requires `name` and `instructions`." };
  }

  const triggers = normalizeTriggersFromArgs(args.triggers);
  const requiredTools = normalizeStringArray(args.requiredTools);

  if (skills.some((s) => s.name === name)) {
    return {
      ok: false,
      message: `A skill named "${name}" already exists. Use update_skill instead, or pick a different name.`,
    };
  }

  const skill: Skill = {
    id: newSkillId(),
    name,
    description,
    triggers,
    instructions,
    requiredTools,
    createdBy: "ai-builder",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    enabled: true,
  };

  const nextSkills = [...skills, skill];
  return {
    ok: true,
    message: `Created skill "${name}" (id: ${skill.id}). It will activate on: ${triggers.keywords.join(", ") || "(no keywords)"}.`,
    nextSkills,
  };
}

function runUpdateSkill(
  args: Record<string, unknown>,
  skills: Skill[],
): BuilderToolResult {
  const id = typeof args.id === "string" ? args.id.trim() : "";
  if (!id) return { ok: false, message: "update_skill requires `id`." };
  const target = skills.find((s) => s.id === id);
  if (!target) return { ok: false, message: `No skill found with id "${id}".` };

  const updates: Partial<Skill> = {};
  if (typeof args.name === "string") updates.name = args.name.trim();
  if (typeof args.description === "string") updates.description = args.description.trim();
  if (typeof args.instructions === "string") updates.instructions = args.instructions.trim();
  if (typeof args.enabled === "boolean") updates.enabled = args.enabled;
  if (args.triggers !== undefined) updates.triggers = normalizeTriggersFromArgs(args.triggers);
  if (args.requiredTools !== undefined) updates.requiredTools = normalizeStringArray(args.requiredTools);

  if (Object.keys(updates).length === 0) {
    return { ok: false, message: "update_skill requires at least one field to change." };
  }

  const nextSkills = skills.map((s) =>
    s.id === id ? { ...s, ...updates, updatedAt: Date.now() } : s,
  );

  return {
    ok: true,
    message: `Updated skill "${updates.name ?? target.name}" (id: ${id}). Fields changed: ${Object.keys(updates).join(", ")}.`,
    nextSkills,
  };
}

function runDeleteSkill(
  args: Record<string, unknown>,
  skills: Skill[],
): BuilderToolResult {
  const id = typeof args.id === "string" ? args.id.trim() : "";
  if (!id) return { ok: false, message: "delete_skill requires `id`." };
  const target = skills.find((s) => s.id === id);
  if (!target) return { ok: false, message: `No skill found with id "${id}".` };

  const nextSkills = skills.filter((s) => s.id !== id);
  return {
    ok: true,
    message: `Deleted skill "${target.name}" (id: ${id}).`,
    nextSkills,
  };
}

function runListSkills(skills: Skill[]): BuilderToolResult {
  if (skills.length === 0) {
    return { ok: true, message: "No skills yet." };
  }
  const payload = skills.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    enabled: s.enabled,
    createdBy: s.createdBy,
    keywords: s.triggers.keywords,
    urlPatterns: s.triggers.urlPatterns ?? [],
  }));
  return { ok: true, message: JSON.stringify(payload, null, 2) };
}

function normalizeTriggersFromArgs(value: unknown): SkillTriggers {
  if (!value || typeof value !== "object") {
    return { keywords: [] };
  }
  const obj = value as Record<string, unknown>;
  return {
    keywords: normalizeStringArray(obj.keywords),
    urlPatterns: normalizeStringArray(obj.urlPatterns),
    semantic: typeof obj.semantic === "string" ? obj.semantic.trim() : undefined,
  };
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
}
