import { describe, expect, it } from 'vitest';
import { withLightReasoning } from './provider';

/** A fake fetch that records every body it was sent and answers with the given responses in turn. */
function recordingFetch(responses: readonly Response[]) {
    const bodies: unknown[] = [];
    let index = 0;
    const fake: typeof fetch = (_input, init) => {
        bodies.push(typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body);
        return Promise.resolve(responses[Math.min(index++, responses.length - 1)]);
    };
    return { fake, bodies };
}

const URL_ = 'https://openrouter.ai/api/v1/chat/completions';
const send = (model: string) => ({ method: 'POST', body: JSON.stringify({ model, messages: [] }) });

describe('withLightReasoning', () => {
    it('leaves a request that already sets reasoning alone', async() => {
        const { fake, bodies } = recordingFetch([new Response('{}')]);
        await withLightReasoning(fake)(URL_, { method: 'POST', body: JSON.stringify({ model: 'a:free', reasoning: { effort: 'high' }}) });
        expect(bodies).toEqual([{ model: 'a:free', reasoning: { effort: 'high' }}]);
    });

    it('switches reasoning off for a free model', async() => {
        const { fake, bodies } = recordingFetch([new Response('{}')]);
        await withLightReasoning(fake)(URL_, send('nvidia/nemotron-3.5-super-vl:free'));
        expect(bodies).toEqual([{ model: 'nvidia/nemotron-3.5-super-vl:free', messages: [], reasoning: { enabled: false }}]);
    });

    it('asks paid models for minimal effort (many refuse "off")', async() => {
        const { fake, bodies } = recordingFetch([new Response('{}')]);
        await withLightReasoning(fake)(URL_, send('anthropic/claude-sonnet-5.5'));
        expect(bodies).toEqual([{ model: 'anthropic/claude-sonnet-5.5', messages: [], reasoning: { effort: 'minimal' }}]);
    });

    it('asks again without the setting when the model refuses it', async() => {
        const refusal = new Response('{"error":{"message":"Reasoning is mandatory for this endpoint and cannot be disabled."}}', { status: 400 });
        const { fake, bodies } = recordingFetch([refusal, new Response('{"ok":true}')]);
        const response = await withLightReasoning(fake)(URL_, send('some/model:free'));
        expect(await response.json()).toEqual({ ok: true });
        expect(bodies).toEqual([{ model: 'some/model:free', messages: [], reasoning: { enabled: false }}, { model: 'some/model:free', messages: [] }]);
    });

    it('passes any other 400 through untouched', async() => {
        const { fake, bodies } = recordingFetch([new Response('{"error":"invalid schema"}', { status: 400 })]);
        const response = await withLightReasoning(fake)(URL_, send('some/model:free'));
        expect(response.status).toBe(400);
        expect(bodies).toHaveLength(1);
    });
});
