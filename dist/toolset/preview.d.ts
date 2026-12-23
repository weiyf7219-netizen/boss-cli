export type PreviewOptions = {
    candidateTarget: string;
    candidateIndex?: number;
    /** 预览后保留详情弹层，供 `boss favorite` 直接复用（仅常规搜索页支持） */
    keepOpen?: boolean;
    /** 只关闭当前已打开的在线简历弹层，不预览候选人 */
    closeOnly?: boolean;
};
export declare function runPreview(options: PreviewOptions): Promise<string>;
//# sourceMappingURL=preview.d.ts.map