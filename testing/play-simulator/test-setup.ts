import '@zgeoff/bun-test-extended';
import { resolveServiceURL } from '@vers/mock-services';
import { resolveTestServiceKeyPair, setupBunTestDB } from '@vers/service-test-utils/bun';
import { registerBunTestCleanup } from '@vers/test-utils/bun';
import { exportPKCS8, generateKeyPair } from 'jose';
import { ENGINE_HASH } from './src/current-code/constants';

await setupBunTestDB();

const serviceKeyPair = await resolveTestServiceKeyPair();
const outboundKeyPair = await generateKeyPair('EdDSA', { extractable: true });

process.env['API_IDENTIFIER'] = 'play-simulator';
process.env['DATABASE_URL'] = 'postgres://unused';
process.env['KEYS_SERVICE_URL'] = resolveServiceURL('keys');
process.env['LOG_LEVEL'] = 'fatal';
process.env['REPLAY_SERVICE_URL'] = resolveServiceURL('replay');
process.env['SERVICE_AUTH_JWKS'] = serviceKeyPair.jwksJSON;

process.env['SERVICE_AUTH_PRIVATE_KEY'] = await exportPKCS8(outboundKeyPair.privateKey);

process.env['SIM_ENGINE_HASH'] = ENGINE_HASH;

registerBunTestCleanup();
