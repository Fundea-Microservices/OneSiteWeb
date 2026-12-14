// En los despliegues por GitHub Actions este archivo se sobrescribe con los secrets
// (ver .github/workflows/cd-production.yml y cd-develop.yml). Estos valores solo
// aplican a un `ng build` local.
import { VERSION, VERSION_CODE } from './version';

const API_URL = 'https://api.fundea.org.gt:3000/'

const AGENTE = {
    endpoint: 'https://flujoslocales.fundea.org.gt/webhook/file/v1/analisis',
    apiKey: '1234567890'
}

export const environment = {
    production: true,
    version: VERSION,
    versionCode: VERSION_CODE,
    path: API_URL,
    apiPath: (API_URL) + 'v1',
    tokenCheckInterval: 5,  // minutos
    agente: AGENTE
};