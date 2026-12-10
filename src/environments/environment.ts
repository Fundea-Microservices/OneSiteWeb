const API_URL = 'https://api.serviciosfundea.org/'

const AGENTE = {
    endpoint: 'https://flujoslocales.fundea.org.gt/webhook/file/v1/analisis',
    apiKey: '1234567890'
}

export const environment = {
    production: true,
    version: '1.1.0',
    versionCode: 10100,
    path: API_URL,
    apiPath: (API_URL) + 'v1',
    tokenCheckInterval: 5,  // minutos
    agente: AGENTE
};