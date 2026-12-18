/**
 * BOSS 能力清单：静态声明，不访问平台。
 * 只描述当前真实行为；未接入的筛选明确标成 unsupported/planned，避免调用方误配。
 */
type FilterMode = 'server' | 'client' | 'unsupported' | 'planned';
interface FilterCapability {
    mode: FilterMode;
    note?: string;
}
interface CommandCapability {
    filters: Record<string, FilterCapability>;
    pagination: {
        mode: string;
        maxLimit?: number;
        note?: string;
    };
    output: {
        text: boolean;
        json: boolean;
        envelope: boolean;
    };
    note?: string;
}
export declare function buildCapabilities(cliVersion: string): {
    schemaVersion: number;
    cliVersion: string;
    idFields: {
        search: string;
        recommend: string;
        note: string;
    };
    exitCodes: {
        '0': string;
        '1': string;
        '2': string;
        '3': string;
        '4': string;
        '5': string;
    };
    commands: {
        search: CommandCapability;
        recommend: CommandCapability;
        list: CommandCapability;
        positions: CommandCapability;
        preview: CommandCapability;
        greet: CommandCapability;
        'greet-batch': CommandCapability;
        'interview-invite': CommandCapability;
    };
};
export {};
//# sourceMappingURL=capabilities.d.ts.map