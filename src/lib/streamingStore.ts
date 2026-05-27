// streamingStore.ts —— 局部化流式状态
//
// 目标:在流式输出期间,避免每个 chunk 都触发 setConversations 这种全局大状态变更,
// 因为后者会让整棵会话树参与 React 协调(diff)。即使 MessageView 已经被 memo,
// 父组件 App 自己仍会重渲并调度子树。
//
// 方案:把"正在输出的那条 assistant 消息的 content"放到外部 store,
// 由该消息对应的 MessageView 通过 useSyncExternalStore 订阅,只刷新它自己。
// 全局 conversations 仍按节流 / 流结束写入,用于持久化、撤销、滚动定位等。
//
// 这等价于把"高频小粒度更新"和"低频大粒度更新"分离:
//   - 高频 -> 局部订阅 store(成本 O(1),只触发一个 bubble 重渲)
//   - 低频 -> 全局 setConversations(commit interval 触发,~1-2s 一次)

import type { ContentBlock } from "../providers";
import { useSyncExternalStore } from "react";

type Listener = () => void;

interface Entry {
  blocks: ContentBlock[] | null;
  listeners: Set<Listener>;
}

const entries = new Map<string, Entry>();

function getOrCreate(messageId: string): Entry {
  let e = entries.get(messageId);
  if (!e) {
    e = { blocks: null, listeners: new Set() };
    entries.set(messageId, e);
  }
  return e;
}

/** 流式写入:只通知该消息的订阅者。*/
export function setStreamingBlocks(
  messageId: string,
  blocks: ContentBlock[],
): void {
  const e = getOrCreate(messageId);
  e.blocks = blocks;
  e.listeners.forEach((l) => l());
}

/** 流结束 / 兜底清理:清空该消息在 store 中的覆盖。
 *  之后该消息会从全局 conversations 直接读取,不再被局部覆盖。*/
export function clearStreamingBlocks(messageId: string): void {
  const e = entries.get(messageId);
  if (!e) return;
  e.blocks = null;
  e.listeners.forEach((l) => l());
  if (e.listeners.size === 0) entries.delete(messageId);
}

function subscribe(messageId: string, listener: Listener): () => void {
  const e = getOrCreate(messageId);
  e.listeners.add(listener);
  return () => {
    e.listeners.delete(listener);
    if (e.listeners.size === 0 && e.blocks === null) {
      entries.delete(messageId);
    }
  };
}

function getSnapshot(messageId: string): ContentBlock[] | null {
  return entries.get(messageId)?.blocks ?? null;
}

/**
 * Hook:在 MessageView 内调用。
 * - 如果该 messageId 当前有 streaming 覆盖,返回覆盖的 blocks。
 * - 否则返回 null,组件回退到使用 props.message.content。
 */
export function useStreamingBlocks(
  messageId: string,
): ContentBlock[] | null {
  return useSyncExternalStore(
    (listener) => subscribe(messageId, listener),
    () => getSnapshot(messageId),
    () => null, // SSR: 不参与
  );
}
