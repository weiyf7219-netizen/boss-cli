import { type RecommendCommandResult } from '../toolset/index.js';
import type { NormalSearchCommandResult } from '../toolset/normal-search.js';
import type { ListCommandResult } from '../toolset/list.js';
/** `readline.question` 在 Ctrl+C 时会抛出 AbortError，视为正常结束而非业务错误 */
export declare function isReadlineAbortError(e: unknown): boolean;
/**
 * 执行一条子命令并返回结果（与传入 `process.argv` 切片语义一致，不含 `boss` 本身）。
 * 默认返回纯文本；结构化命令（目前是 search）在 --json/--envelope 时返回对象。
 */
export declare function executeCommand(argv: string[]): Promise<string | NormalSearchCommandResult | ListCommandResult | RecommendCommandResult>;
export declare function runOneCommand(argv: string[]): Promise<void>;
export declare function runCli(argv: string[]): Promise<void>;
//# sourceMappingURL=cliRouter.d.ts.map