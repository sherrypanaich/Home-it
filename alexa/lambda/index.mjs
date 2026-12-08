// Home it for Alexa devices: paste this whole file into your AWS Lambda function (Node.js 22 or newer).
// It passes each Alexa smart home request to your Home it and gives back Home it's answer. Nothing is kept here.
// Two settings under Configuration > Environment variables:
//   HOME_IT_URL   your Home it address, e.g. https://home.budgetit.ca
//   HOME_IT_KEY   the Lambda key from Home it (Settings > Assistant > Alexa > Make sign-in details)
export const handler = async (event) => {
  const h = (event && event.directive && event.directive.header) || {};
  const oops = (type, message) => ({ event: { header: { namespace: 'Alexa', name: 'ErrorResponse', messageId: crypto.randomUUID(), payloadVersion: '3', ...(h.correlationToken ? { correlationToken: h.correlationToken } : {}) },
    ...(event?.directive?.endpoint ? { endpoint: { endpointId: event.directive.endpoint.endpointId } } : {}), payload: { type, message } } });
  try {
    const r = await fetch(String(process.env.HOME_IT_URL || '').replace(/\/+$/, '') + '/alexa/home', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Home-It-Key': process.env.HOME_IT_KEY || '' },
      body: JSON.stringify(event), signal: AbortSignal.timeout(7500) });
    if (r.status === 401) return oops('INVALID_AUTHORIZATION_CREDENTIAL', 'The Lambda key doesn’t match Home it');
    if (!r.ok) return oops('ENDPOINT_UNREACHABLE', 'Home it answered ' + r.status);
    return await r.json();
  } catch (e) {
    return oops('ENDPOINT_UNREACHABLE', 'Home it didn’t answer');
  }
};
