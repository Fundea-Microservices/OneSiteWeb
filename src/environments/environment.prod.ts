import { VERSION, VERSION_CODE } from './version';

export const environment = {
    production: true,
    version: VERSION,
    versionCode: VERSION_CODE,
    path: 'https://SECRET-API-URL.test/',
    apiPath: 'https://SECRET-API-URL.test/v1',
    tokenCheckInterval: 5,
    agente: {
        endpoint: 'https://SECRET-AGENTE.test',
        apiKey: 'x'
    }
};
