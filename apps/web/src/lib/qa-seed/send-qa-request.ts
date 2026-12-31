import { recordQARequestRefusal } from '../metrics/record-qa-request-refusal';
import { createEdgeServiceToken } from '../rpc/create-edge-service-token';
import { forwardServiceRequest } from '../rpc/forward-service-request';
import { SERVICE_URLS } from '../rpc/service-urls';
import type { AttemptClock } from '../rpc/types';
import { pickQARequestRoute } from './pick-qa-request-route';
import { probeQAUser } from './probe-qa-user';
import type { QARequestRefusal } from './types';

export interface SendQARequestOptions {
  readonly clock?: AttemptClock;
  readonly configuredToken: string | undefined;
}

const QA_PATH_PREFIX = '/api/qa';

export async function sendQARequest(
  request: Request,
  options: Readonly<SendQARequestOptions>,
): Promise<Response> {
  const procedurePath = new URL(request.url).pathname
    .slice(QA_PATH_PREFIX.length)
    .split('/')
    .filter((segment) => segment !== '');

  const route = pickQARequestRoute({
    authorization: request.headers.get('authorization'),
    configuredToken: options.configuredToken,
    procedurePath,
  });

  if (route.kind === 'refused') {
    return sendRefusal(route.reason);
  }

  // the accounts service holds its QA procedures to the QA domain itself, but the activity service
  // knows a user only by ID
  if (route.service === 'activity' && !(await probeQAUser(request))) {
    return sendRefusal('not-qa-user');
  }

  const token = await createEdgeServiceToken({
    actingUserID: null,
    audience: route.service,
    scope: 'qa:seed',
  });

  return forwardServiceRequest(request, {
    ...(options.clock !== undefined && { clock: options.clock }),
    retryable: false,
    service: route.service,
    target: new URL(`/rpc/${route.procedure}`, SERVICE_URLS[route.service]),
    token,
  });
}

const REFUSAL_STATUS: Readonly<Record<QARequestRefusal, number>> = {
  disabled: 404,
  'not-qa-user': 403,
  unauthorized: 401,
  'unknown-procedure': 404,
};

function sendRefusal(reason: QARequestRefusal): Response {
  recordQARequestRefusal(reason);

  return new Response(null, { status: REFUSAL_STATUS[reason] });
}
