import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';

export {
  activityRefusalsMonitorName,
  alarmsNotifierName,
  baselineDashboardUID,
  downMonitorNames,
  droppedEmailMonitorName,
  fileCopyMonitorName,
  ingestTokenName,
  logsDatasetName,
  mcpTokenName,
  metricsDatasetName,
  overdueRequestsMonitorName,
  replayParkedMonitorName,
  replayPokeFailedMonitorName,
  replayQuarantinedMonitorName,
  serverErrorsMonitorName,
  slowRequestsMonitorName,
  tracesDatasetName,
} from './axiom.ts';

export {
  databaseURLSecretName,
  discordWebhookURLSecretName,
  dotenvAppWebDevSecretName,
  dotenvAppWebE2ESecretName,
  flyAPITokenSecretName,
  labelCount,
  mainProtectionRulesetName,
  neonAPIKeySecretName,
  productionBranchPattern,
  productionEnvironmentName,
  sentryAuthTokenSecretName,
  sentryDSNVariableName,
  serviceAuthJWKSVariableName,
} from './github.ts';

export {
  neonDevBranchName,
  neonDevEndpointID,
  neonMainBranchName,
  neonMainEndpointID,
  neonMCPDevRoleName,
  neonMCPRORoleName,
  neonProjectName,
} from './neon.ts';

const config = new pulumi.Config();

const zoneId = config.require('zoneId');
const zoneName = config.require('zoneName');
const appHostname = config.require('appHostname');

// Apex and www both resolve to the Fly app. Cloudflare flattens the apex CNAME to
// the app's addresses, so no Fly IP is hardcoded here. Records stay DNS-only
// (unproxied) so Fly terminates TLS directly via its own managed certificates.
const apex = new cloudflare.DnsRecord('apex', {
  zoneId,
  name: zoneName,
  type: 'CNAME',
  content: appHostname,
  ttl: 1,
  proxied: false,
});

const www = new cloudflare.DnsRecord('www', {
  zoneId,
  name: `www.${zoneName}`,
  type: 'CNAME',
  content: appHostname,
  ttl: 1,
  proxied: false,
});

// Resend sending domain records. TXT content is quote-wrapped: the Cloudflare API stores TXT
// values quoted, and unquoted input re-diffs on every plan.
const resendDKIM = new cloudflare.DnsRecord('resend-dkim', {
  zoneId,
  name: `resend._domainkey.transactional.${zoneName}`,
  type: 'TXT',
  content:
    '"p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDXpfNhIJ/kY0xppICdEmDeaVBWb1rZUhhlVrW2BvD/F1v3cEHSoZeiDxx+Hl+5x6ewydAxQ3abToYMK+H2mDYoAh19xXCOCyWttCiuhbOzdVHSX1pVUnJqr5nOnWpCOczmRzsjzxbd+2AZGUyQd5voFxU/7/PRafZbZ8zFS1zMlQIDAQAB"',
  ttl: 1,
});

const resendReturnPathMX = new cloudflare.DnsRecord('resend-return-path-mx', {
  zoneId,
  name: `send.transactional.${zoneName}`,
  type: 'MX',
  content: 'feedback-smtp.ap-northeast-1.amazonses.com',
  priority: 10,
  ttl: 1,
});

const resendReturnPathSPF = new cloudflare.DnsRecord('resend-return-path-spf', {
  zoneId,
  name: `send.transactional.${zoneName}`,
  type: 'TXT',
  content: '"v=spf1 include:amazonses.com ~all"',
  ttl: 1,
});

// p=none observes only: DMARC reports flow without asking receivers to reject, which is the
// safe starting policy for a fresh sending domain.
const resendDMARC = new cloudflare.DnsRecord('resend-dmarc', {
  zoneId,
  name: `_dmarc.transactional.${zoneName}`,
  type: 'TXT',
  content: '"v=DMARC1; p=none;"',
  ttl: 1,
});

// Receiving domain for QA test inboxes: Resend accepts mail for any address on the domain once
// this MX resolves, and the Receiving API serves the messages back to the qa-inbox script.
const resendQAReceivingMX = new cloudflare.DnsRecord('resend-qa-receiving-mx', {
  zoneId,
  name: `qa.${zoneName}`,
  type: 'MX',
  content: 'inbound-smtp.ap-northeast-1.amazonaws.com',
  priority: 10,
  ttl: 1,
});

// Resend holds a receiving-only domain at "pending" until its DKIM record resolves too, and the
// inbound endpoint bounces mail for a pending domain, so the record is required for receiving.
const resendQADKIM = new cloudflare.DnsRecord('resend-qa-dkim', {
  zoneId,
  name: `resend._domainkey.qa.${zoneName}`,
  type: 'TXT',
  content:
    '"p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCx4qquTvf3g7t6a80p1A1XVqWQBip7B6hOEfc0YniUYnQhblPz/T5BdFU6x1O9bCzjrByqbCkN1+A5gLsNbuazFlbrTBKJVxFhikChOE9zaViGfaclgZ/mc52th54LP4jeXkGsJFpu+Ioo4gX1+xMvEhkQnhZYJ2XsOhoYXq1a9QIDAQAB"',
  ttl: 1,
});

// The return-path pair completes Resend's verification of the domain; without it the domain
// stays partially verified, and a re-check can drop back to pending.
const resendQAReturnPathMX = new cloudflare.DnsRecord('resend-qa-return-path-mx', {
  zoneId,
  name: `send.qa.${zoneName}`,
  type: 'MX',
  content: 'feedback-smtp.ap-northeast-1.amazonses.com',
  priority: 10,
  ttl: 1,
});

const resendQAReturnPathSPF = new cloudflare.DnsRecord('resend-qa-return-path-spf', {
  zoneId,
  name: `send.qa.${zoneName}`,
  type: 'TXT',
  content: '"v=spf1 include:amazonses.com ~all"',
  ttl: 1,
});

export const apexRecord = apex.name;
export const wwwRecord = www.name;
export const resendDKIMRecord = resendDKIM.name;
export const resendReturnPathMXRecord = resendReturnPathMX.name;
export const resendReturnPathSPFRecord = resendReturnPathSPF.name;
export const resendDMARCRecord = resendDMARC.name;
export const resendQAReceivingMXRecord = resendQAReceivingMX.name;
export const resendQADKIMRecord = resendQADKIM.name;
export const resendQAReturnPathMXRecord = resendQAReturnPathMX.name;
export const resendQAReturnPathSPFRecord = resendQAReturnPathSPF.name;
