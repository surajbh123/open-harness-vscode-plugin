/**
 * Browser-safe shared TypeScript interfaces and types for chat messages,
 * streaming assistant turns, tool calls, plan steps, and usage metrics.
 *
 * Kept free of `vscode` and Node-only imports so both extension-host stores
 * and browser-bundled webview renderers share a single canonical contract.
 */

import type {
	ChatMessageRole,
	ContextReference,
	InlineMentionSpan,
} from './context/contextTypes';
import type { SelectedLineChunk } from './lineStore';

/** Value type for prompt composer options (dropdown IDs or legacy boolean toggles). */
export type PromptOptionValue = string | boolean;

/** Lifecycle status of an assistant or user chat message. */
export type ChatMessageStatus = 'streaming' | 'completed' | 'cancelled' | 'error';

/** Normalized tool call category stored on an assistant message turn. */
export type ToolCallKind = 'read' | 'edit' | 'command' | 'search' | 'mcp' | 'subagent' | 'other';

/** Execution status of a recorded tool call. */
export type ToolCallStatus = 'pending' | 'running' | 'completed' | 'failed';

/** File location associated with a tool call for quick navigation. */
export interface ToolCallLocation {
	path: string;
	line?: number;
}

/** Proposed or applied file diff attached to a tool call record. */
export interface ToolCallDiff {
	filePath: string;
	oldText?: string;
	newText?: string;
	patch?: string;
}

/** Persisted summary of a tool call executed during an assistant turn. */
export interface ToolCallRecord {
	toolCallId: string;
	kind: ToolCallKind;
	title: string;
	status: ToolCallStatus;
	input?: unknown;
	output?: unknown;
	locations?: ToolCallLocation[];
	diff?: ToolCallDiff;
}

/** Single step in an agent's structured execution plan. */
export interface PlanStepRecord {
	title: string;
	status: string;
}

/** Token and optional USD cost accounting for a message turn. */
export interface MessageUsageRecord {
	inputTokens: number;
	cachedInputTokens: number;
	outputTokens: number;
	reasoningTokens?: number;
	costUsd?: number;
}

/** Unified chat message stored for both user prompts and streamed assistant turns. */
export interface ChatMessage {
	id: string;
	role?: ChatMessageRole;
	text: string;
	timestamp: number;
	selectedOptions?: Record<string, PromptOptionValue>;
	attachedSelections?: SelectedLineChunk[];
	attachedContext?: ContextReference[];
	inlineMentions?: InlineMentionSpan[];
	references?: ContextReference[];
	harnessId?: string;
	externalSessionId?: string;
	turnId?: string;
	modelId?: string;
	status?: ChatMessageStatus;
	errorMessage?: string;
	thoughts?: string;
	toolCalls?: ToolCallRecord[];
	planSteps?: PlanStepRecord[];
	usage?: MessageUsageRecord;
	/** Epoch ms when this assistant turn reached a terminal status. */
	completedAt?: number;
	/** Total wall-clock turn duration in milliseconds from start to completion. */
	durationMs?: number;
	/** Elapsed milliseconds from turn start until the first streamed text or thought chunk. */
	firstTokenMs?: number;
}

/** Backward-compatible alias used across existing side-panel modules. */
export type UserMessage = ChatMessage;

/** Optional context payload captured alongside a newly submitted user message. */
export interface AddMessageContextOptions {
	role?: ChatMessageRole;
	attachedContext?: readonly ContextReference[];
	inlineMentions?: readonly InlineMentionSpan[];
	references?: readonly ContextReference[];
}

/** Metadata attached when creating a streaming assistant placeholder message. */
export interface AssistantPlaceholderMeta {
	harnessId: string;
	externalSessionId?: string;
	turnId: string;
	modelId?: string;
}

/** Optional timing metrics captured when finalizing a streaming assistant turn. */
export interface FinalizeMessageTiming {
	completedAt?: number;
	durationMs?: number;
	firstTokenMs?: number;
}

/** Patchable turn fields updated incrementally while an assistant turn streams. */
export type MessageTurnStatePatch = Partial<
	Pick<
		ChatMessage,
		'toolCalls' | 'planSteps' | 'usage' | 'references' | 'completedAt' | 'durationMs' | 'firstTokenMs'
	>
>;
