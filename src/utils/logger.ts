const isProduction = import.meta.env.MODE === 'production' || import.meta.env.PROD;

export const logger = {
    info: (...args: any[]) => {
        if (!isProduction) console.log('[INFO]', ...args);
    },
    error: (...args: any[]) => {
        if (!isProduction) console.error('[ERROR]', ...args);
    },
    warn: (...args: any[]) => {
        if (!isProduction) console.warn('[WARN]', ...args);
    },
    debug: (...args: any[]) => {
        if (!isProduction) console.debug('[DEBUG]', ...args);
    },
};
