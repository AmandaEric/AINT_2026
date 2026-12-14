
const REQUEST_TIMEOUT_MS = 20000;
// Reading pictures takes the AI longer.
const IMAGE_REQUEST_TIMEOUT_MS = 45000;

// images: [{ mimeType: "image/jpeg", data: "<base64>" }]
const timeoutFor = (images) => (images?.length ? IMAGE_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
// 529 is Anthropic's "overloaded" status.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 529]);

// Claude thinks before it answers, so give it longer.
const CLAUDE_TIMEOUT_MS = 60000;
const CLAUDE_IMAGE_TIMEOUT_MS = 90000;

// Every provider the AI settings page can choose. The server only
// accepts these names.
export const AI_PROVIDER_IDS = [
    "gemini",
    "openai",
    "anthropic",
    "groq",
    "openrouter",
    "mistral",
    "deepseek",
    "xai",
    "together",
    "fireworks",
    "cerebras",
];

// Providers that speak the same chat-completions format as OpenAI.
// jsonMode: the provider accepts response_format json_object.
const OPENAI_COMPATIBLE = {
    mistral: { url: "https://api.mistral.ai/v1/chat/completions", jsonMode: true },
    deepseek: { url: "https://api.deepseek.com/chat/completions", jsonMode: true },
    xai: { url: "https://api.x.ai/v1/chat/completions", jsonMode: true },
    together: { url: "https://api.together.xyz/v1/chat/completions" },
    fireworks: { url: "https://api.fireworks.ai/inference/v1/chat/completions" },
    cerebras: { url: "https://api.cerebras.ai/v1/chat/completions" },
};

function httpError(status, body) {
    const err = new Error(`HTTP ${status}: ${body.slice(0, 200)}`);
    err.status = status;
    return err;
}

function isRetryable(err) {
    return (
        RETRYABLE_STATUS.has(err.status) ||
        err.name === "TimeoutError" ||
        (err instanceof TypeError && err.message === "fetch failed")
    );
}

async function withRetry(fn, tries = 3) {
    for (let i = 0; i < tries; i++) {
        try {
            return await fn();
        } catch (err) {
            if (!isRetryable(err) || i === tries - 1) throw err;
            await new Promise((r) =>
                setTimeout(r, 1000 * 2 ** i + Math.random() * 300)
            );
        }
    }
}

async function callGemini({ apiKey, model, prompt, images = [] }) {
    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
                contents: [{
                    parts: [
                        { text: prompt },
                        ...images.map((img) => ({
                            inline_data: { mime_type: img.mimeType, data: img.data },
                        })),
                    ],
                }],
                generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0.2,
                },
            }),
            signal: AbortSignal.timeout(timeoutFor(images)),
        }
    );

    if (!response.ok) throw httpError(response.status, await response.text());

    const data = await response.json();
    const text = (data.candidates?.[0]?.content?.parts || [])
        .map((part) => part.text || "")
        .join("");

    if (!text) throw new Error("Empty response from Gemini");
    return text;
}

async function callAnthropic({ apiKey, model, prompt, images = [] }) {
    const content = [
        ...images.map((img) => ({
            type: "image",
            source: { type: "base64", media_type: img.mimeType, data: img.data },
        })),
        { type: "text", text: prompt },
    ];

    const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
            model,
            max_tokens: 16000,
            messages: [{ role: "user", content }],
        }),
        signal: AbortSignal.timeout(
            images.length ? CLAUDE_IMAGE_TIMEOUT_MS : CLAUDE_TIMEOUT_MS
        ),
    });

    if (!response.ok) throw httpError(response.status, await response.text());

    const data = await response.json();

    if (data.stop_reason === "refusal") {
        throw new Error("Claude declined to answer this request.");
    }

    const text = (data.content || [])
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("");

    if (!text) throw new Error("Empty response from Claude");
    return text;
}

async function callOpenAICompatible({
    url,
    apiKey,
    model,
    prompt,
    images = [],
    jsonMode = false,
}) {
    const content = images.length
        ? [
            { type: "text", text: prompt },
            ...images.map((img) => ({
                type: "image_url",
                image_url: { url: `data:${img.mimeType};base64,${img.data}` },
            })),
        ]
        : prompt;

    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
            model,
            temperature: 0.2,
            messages: [{ role: "user", content }],
            ...(jsonMode && {
                response_format: { type: "json_object" },
            }),
        }),
        signal: AbortSignal.timeout(timeoutFor(images)),
    });

    if (!response.ok) throw httpError(response.status, await response.text());

    const data = await response.json();
    const text = data.choices?.[0]?.message?.content;

    if (!text) throw new Error("Empty response from provider");
    return text;
}

async function callProvider(settings, prompt, images = []) {
    const { provider, apiKey, model } = settings;

    if (!apiKey) throw new Error(`${provider} API key is missing.`);
    if (!model) throw new Error(`${provider} model is missing.`);

    switch (provider) {
        case "gemini":
            return withRetry(() =>
                callGemini({ apiKey, model, prompt, images })
            );

        case "openai":
            return withRetry(() =>
                callOpenAICompatible({
                    url: "https://api.openai.com/v1/chat/completions",
                    apiKey,
                    model,
                    prompt,
                    images,
                    jsonMode: true,
                })
            );

        case "groq":
            return withRetry(() =>
                callOpenAICompatible({
                    url: "https://api.groq.com/openai/v1/chat/completions",
                    apiKey,
                    model,
                    prompt,
                    images,
                    jsonMode: true,
                })
            );

        case "openrouter":
            return withRetry(() =>
                callOpenAICompatible({
                    url: "https://openrouter.ai/api/v1/chat/completions",
                    apiKey,
                    model,
                    prompt,
                    images,
                })
            );

        case "anthropic":
            return withRetry(() =>
                callAnthropic({ apiKey, model, prompt, images })
            );

        default: {
            const compatible = OPENAI_COMPATIBLE[provider];
            if (!compatible) throw new Error("Unsupported AI provider.");

            return withRetry(() =>
                callOpenAICompatible({
                    url: compatible.url,
                    apiKey,
                    model,
                    prompt,
                    images,
                    jsonMode: Boolean(compatible.jsonMode),
                })
            );
        }
    }
}

export async function generateWithProvider(settings, prompt) {
    return callProvider(settings, prompt);
}

export async function generateWithFailover(prompt, settings, images = []) {
    if (!settings?.provider || !settings?.apiKey || !settings?.model) {
        throw new Error("School AI settings are not configured.");
    }

    const providers = [
        {
            provider: settings.provider,
            apiKey: settings.apiKey,
            model: settings.model,
        },
    ];

    // The backup needs its own model: model names differ between providers.
    if (settings.backupProvider && settings.backupApiKey && settings.backupModel) {
        providers.push({
            provider: settings.backupProvider,
            apiKey: settings.backupApiKey,
            model: settings.backupModel,
        });
    }

    const errors = [];

    for (const provider of providers) {
        try {
            const text = await callProvider(provider, prompt, images);

            console.log(`AI answered using: ${provider.provider}`);

            return {
                text,
                provider: provider.provider,
            };
        } catch (err) {
            console.warn(
                `${provider.provider} failed: ${err.message}`
            );
            errors.push(`${provider.provider}: ${err.message}`);
        }
    }

    throw new Error("All configured AI providers failed. " + errors.join(" | "));
}
