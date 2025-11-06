import { GoogleGenAI, Type, Modality, GenerateContentResponse } from "@google/genai";
// Fix: Import GroundingSource type to support returning search sources.
import type { ImageData, GeneratedIdea, SuggestedTheme, BrandIdentity, Platform, GroundingSource } from '../types';

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable not set.");
}

const fileToGenerativePart = (base64: string, mimeType: string) => {
    return {
        inlineData: {
            data: base64,
            mimeType
        },
    };
};

const extractImageData = (response: GenerateContentResponse): string => {
    const candidate = response.candidates?.[0];
    const imagePart = candidate?.content?.parts?.find(p => p.inlineData);

    if (imagePart?.inlineData?.data) {
        return imagePart.inlineData.data;
    }
    
    let errorMessage = "No image data in response. The model did not generate an image.";
    if (candidate?.finishReason === 'SAFETY') {
        errorMessage = "Image generation was blocked due to safety settings. Please adjust your prompt or image.";
    } else if (candidate?.finishReason) {
        errorMessage = `Image generation failed. Reason: ${candidate.finishReason}.`;
    }

    // This log is for developer debugging and won't be visible to the end user, but it's good practice.
    console.error("Image generation failed. Full response:", JSON.stringify(response, null, 2));
    throw new Error(errorMessage);
};

const applyBrandIdentityToPrompt = (basePrompt: string, brandIdentity: BrandIdentity | null): string => {
    if (!brandIdentity) return basePrompt;

    const brandInstructions: string[] = [];

    if (brandIdentity.voice?.trim()) {
        brandInstructions.push(`The brand's voice is '${brandIdentity.voice}'.`);
    }
    if (brandIdentity.primaryColor && brandIdentity.secondaryColor) {
        brandInstructions.push(`Subtly use brand colors (primary: ${brandIdentity.primaryColor}, secondary: ${brandIdentity.secondaryColor}) in the scene's composition, lighting, or background elements.`);
    }
    if (brandIdentity.primaryFont?.trim() && brandIdentity.secondaryFont?.trim()) {
        brandInstructions.push(`For any text, use a bold, impactful font visually similar to '${brandIdentity.primaryFont}' for headlines, and a clean, legible font visually similar to '${brandIdentity.secondaryFont}' for body text.`);
    } else if (brandIdentity.primaryFont?.trim()) {
        brandInstructions.push(`For any text, use a font visually similar to '${brandIdentity.primaryFont}'.`);
    }

    if (brandInstructions.length > 0) {
        return `${basePrompt}\n\nAdhere to the brand's identity: ${brandInstructions.join(' ')}`;
    }
    
    return basePrompt;
}

export const validateApiKey = async (): Promise<{ valid: boolean; message: string }> => {
    try {
        // Re-initialize client just before the call to ensure the latest key is used.
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
        // Use a lightweight, non-generative call to check the key's validity and permissions.
        await ai.models.countTokens({
            model: 'gemini-2.5-flash',
            contents: { parts: [{ text: 'valid' }] },
        });
        return { valid: true, message: 'API Key is valid.' };
    } catch (error: any) {
        console.error("API Key validation failed:", error);
        let message = 'API Key is invalid or missing required permissions.';
        if (error.message) {
            if (error.message.includes('API key not valid')) {
                message = 'The provided API Key is not valid. Please check and select a new one.';
            } else if (error.message.includes('permission')) {
                 message = 'The API key is missing required permissions for this model.';
            } else if (error.message.includes('entity was not found')) {
                 message = 'The selected project could not be found. Please choose a different project for your API key.';
            }
        }
        return { valid: false, message };
    }
};

export const generateProductDescription = async (productImage: { base64: string; mimeType: string }): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: "Buatkan deskripsi produk untuk gambar ini." },
                fileToGenerativePart(productImage.base64, productImage.mimeType)
            ]
        }],
        config: {
            systemInstruction: "You are a professional copywriter. Analyze the product in the image and write a concise, compelling, and SEO-friendly product description in Indonesian. Highlight its key features and potential benefits for customers. Keep it under 500 characters."
        }
    });
    return response.text.trim();
};

export const generateAdHeadline = async (adImage: { base64: string; mimeType: string }, description: string): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: `Buatkan satu headline menarik untuk produk ini. Deskripsi: "${description}"` },
                fileToGenerativePart(adImage.base64, adImage.mimeType)
            ]
        }],
        config: {
            systemInstruction: "You are a master copywriter specializing in short, high-impact headlines. Based on the product image and description, generate one catchy headline (hook) in Indonesian. It must be very short (max 5 words) and attention-grabbing."
        }
    });
    return response.text.trim().replace(/["*]/g, '');
};

export const generateProductPoses = async (
    productImage: { base64: string; mimeType: string },
    description: string,
    modelImage: { base64: string; mimeType: string } | null,
    theme: string,
    brandIdentity: BrandIdentity | null
): Promise<GeneratedIdea[]> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    let userQuery = `Analyze this product. Product Description: "${description}"`;
    if (theme) {
        userQuery += `\nPhoto Theme: "${theme}"`;
    }
    userQuery = applyBrandIdentityToPrompt(userQuery, brandIdentity);

    const parts = [
        { text: userQuery },
        fileToGenerativePart(productImage.base64, productImage.mimeType)
    ];
    if (modelImage) {
        parts.push(fileToGenerativePart(modelImage.base64, modelImage.mimeType));
    }

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ parts }],
        config: {
            systemInstruction: `You are a professional product photographer's AI assistant. Your task is to analyze a product, description, and optionally a model's photo, theme, and brand identity. You MUST strictly adhere to the user's theme and brand identity if provided. Generate 6 distinct, creative, and professional 'poses' or 'shots'.

**Interaction with Model (CRITICAL):**
If a model's photo is provided, you MUST create realistic lifestyle photos where the model interacts naturally with the product.
- **For non-wearable items (like food, drinks, electronics):** The model must be shown holding, using, eating, or presenting the product realistically. For example, a model holding a bowl of soup or taking a bite.
- **For wearable items (clothing, accessories):** The model must be wearing the product.
- **ABSOLUTE RULE:** Do NOT merge, blend, or fuse the model and the product in a surreal or abstract manner. The final image must be photorealistic and believable.

For each shot, provide a short, descriptive title (in Indonesian) and a detailed prompt for an AI image generator. The prompt must be in English and designed to create a high-quality, realistic, elegant, and cinematic product photo. Emphasize dramatic lighting, soft focus, sophisticated composition, and a high-end commercial aesthetic. Respond ONLY with a valid JSON array of 6 objects.`,
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        "title": { "type": Type.STRING },
                        "prompt": { "type": Type.STRING }
                    },
                    required: ["title", "prompt"]
                }
            }
        }
    });
    
    return JSON.parse(response.text);
};


export const generateImageFromPrompt = async (
    prompt: string,
    baseImage: { base64: string; mimeType: string },
    modelImage: { base64: string; mimeType: string } | null
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const finalPrompt = `${prompt}, elegant, cinematic, professional product photography, dramatic lighting, 8k, photorealistic`;
    const parts = [
        { text: finalPrompt },
        fileToGenerativePart(baseImage.base64, baseImage.mimeType)
    ];
    if (modelImage) {
        parts.push(fileToGenerativePart(modelImage.base64, modelImage.mimeType));
    }

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });
    
    return extractImageData(response);
};

export const upscaleImage = async (
    imageToUpscale: { base64: string; mimeType: string },
    originalPrompt: string
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const upscalePrompt = `Re-render this image with significantly higher detail and quality. Focus on photorealism, sharp focus, and intricate textures to achieve a cinematic, 8k quality result. Do not change the composition or subject. Original creation prompt for context: "${originalPrompt}"`;

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{
            parts: [
                { text: upscalePrompt },
                fileToGenerativePart(imageToUpscale.base64, imageToUpscale.mimeType)
            ]
        }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};


export const generateSocialCaption = async (
    imageUrl: string,
    description: string,
    theme: string,
    brandIdentity: BrandIdentity | null
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const [header, base64Data] = imageUrl.split(',');
    const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';
    
    let prompt = `Product Description: "${description}"\nPhoto Theme: "${theme}"`;
    
    let systemInstruction = "You are a creative social media manager. Based on the product photo, description, and theme, write an engaging Instagram caption in Indonesian. It should be appealing, concise, and end with 3-5 relevant hashtags.";
    
    if (brandIdentity?.voice) {
        systemInstruction = `You are a creative social media manager embodying the brand voice of '${brandIdentity.voice}'. Based on the product photo, description, and theme, write an engaging Instagram caption in Indonesian that reflects this voice. It should be appealing, concise, and end with 3-5 relevant hashtags.`
    }

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: prompt },
                fileToGenerativePart(base64Data, mimeType)
            ]
        }],
        config: {
            systemInstruction
        }
    });

    return response.text.trim().replace(/["*]/g, '');
};

export const generateVideoFromImage = async (
    imageUrl: string,
    description: string,
    theme: string,
    onProgress: (message: string) => void,
    customPrompt?: string
): Promise<string> => {
    const [header, base64Data] = imageUrl.split(',');
    const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';
    let ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

    let videoPrompt: string;
    if (customPrompt) {
        videoPrompt = customPrompt;
    } else {
        // Stage 1: Generate a video prompt first for better control
        onProgress('Generating a creative video prompt...');
        const promptResponse = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [{
                parts: [
                    { text: `Product Description: "${description}"\nPhoto Theme: "${theme}"` },
                    fileToGenerativePart(base64Data, mimeType)
                ]
            }],
            config: {
                systemInstruction: "You are an AI video prompt writer. Analyze the image, its theme, and description. Generate a creative, concise prompt in English for an image-to-video model. The prompt should describe a short, cinematic animation of the image, including subtle camera movement. Respond ONLY with the prompt text."
            }
        });
        videoPrompt = promptResponse.text.trim();
    }

    // Stage 2: Generate the video using the created prompt
    onProgress('Requesting video generation...');
    // Re-initialize client just before the call to ensure the latest key is used.
    ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    let operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: videoPrompt,
        image: {
            imageBytes: base64Data,
            mimeType: mimeType,
        },
        config: {
            numberOfVideos: 1,
            resolution: '720p',
            aspectRatio: '1:1'
        }
    });

    // Polling for completion
    while (!operation.done) {
        onProgress('Video is processing... this can take a few minutes.');
        await new Promise(resolve => setTimeout(resolve, 10000)); // Poll every 10 seconds
        operation = await ai.operations.getVideosOperation({ operation: operation });
    }

    onProgress('Finalizing and fetching your video...');
    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (!downloadLink) {
        throw new Error("Video generation failed, no download link found.");
    }
    
    // The API key must be appended to the download link
    const fullUrl = `${downloadLink}&key=${process.env.API_KEY}`;
    
    // Fetch the video to create a blob URL, which is more secure and doesn't expose the API key in the video element's src.
    const response = await fetch(fullUrl);
    if (!response.ok) {
        throw new Error("Failed to fetch the generated video.");
    }
    const videoBlob = await response.blob();
    return URL.createObjectURL(videoBlob);
};

export const generateVirtualTryOn = async (
    productImage: { base64: string; mimeType: string },
    modelImage: { base64: string; mimeType: string }
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const prompt = `Dengan menggunakan foto produk dan foto model yang tersedia, buatlah sebuah gambar fotorealistis baru di mana model tersebut sedang mengenakan atau menggunakan produk tersebut. Pastikan hasilnya berkualitas tinggi dan terlihat seperti sesi pemotretan profesional. Pertahankan penampilan model dan detail produk.`;
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{
            parts: [
                { text: prompt },
                fileToGenerativePart(productImage.base64, productImage.mimeType),
                fileToGenerativePart(modelImage.base64, modelImage.mimeType)
            ]
        }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });
    
    return extractImageData(response);
};

export const generateFashionPose = async (
    modelImage: { base64: string; mimeType: string },
    poseDescription: string
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const prompt = `Berdasarkan gambar model yang disediakan, hasilkan gambar baru dengan model yang melakukan pose fesyen sesuai deskripsi berikut: '${poseDescription}'. Jangan mengubah pakaian, latar belakang, atau properti apa pun. Hanya ubah pose model.`;
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{
            parts: [
                { text: prompt },
                fileToGenerativePart(modelImage.base64, modelImage.mimeType)
            ]
        }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};


export const getAdVariations = async (
    adImage: { base64: string; mimeType: string },
    headline: string,
    description: string,
    theme: string,
    brandIdentity: BrandIdentity | null
): Promise<GeneratedIdea[]> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    let userQuery = `Headline: "${headline}"\nDescription: "${description}"`;
    if (theme) {
        userQuery += `\nAd Theme: "${theme}"`;
    }
    userQuery = applyBrandIdentityToPrompt(userQuery, brandIdentity);

    const parts = [
        { text: userQuery },
        fileToGenerativePart(adImage.base64, adImage.mimeType)
    ];

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ parts }],
        config: {
            systemInstruction: "You are an expert AI graphic designer for social media ads. Analyze the product image, headline, description, optional theme, and brand identity. Generate 6 distinct ad variations. For each, provide a JSON object with a 'title' (short name in Indonesian) and a 'prompt' (detailed English prompt for an image generation AI). The prompt MUST instruct the AI to place the provided headline and a key phrase from the description onto the original image in a specific, visually appealing way. Describe text placement (e.g., 'top-center', 'bottom-left'), font style (e.g., 'bold sans-serif', 'elegant script'), color scheme, and any subtle background enhancements (e.g., 'add a soft glow'). Ensure text is legible and complements the image and the brand identity. The original product in the image must not be altered. Respond ONLY with a valid JSON array of 6 objects.",
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        "title": { "type": Type.STRING },
                        "prompt": { "type": Type.STRING }
                    },
                    required: ["title", "prompt"]
                }
            }
        }
    });

    return JSON.parse(response.text);
};

export const generateAdImageWithText = async (
    baseImage: { base64: string; mimeType: string },
    prompt: string,
    headline: string,
    description: string
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const finalPrompt = `${prompt}. The headline text to add is: "${headline}". A key phrase from the description to add is: "${description}". Ensure the text is clearly visible and beautifully integrated.`;
    const parts = [
        { text: finalPrompt },
        fileToGenerativePart(baseImage.base64, baseImage.mimeType)
    ];
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};

export const generatePosterCaption = async (imageUrl: string, productName: string, slogan: string): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const [header, base64Data] = imageUrl.split(',');
    const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: `Product Name: "${productName}"\nSlogan: "${slogan}"` },
                fileToGenerativePart(base64Data, mimeType)
            ]
        }],
        config: {
            systemInstruction: "You are a professional Indonesian copywriter for social media. Analyze the provided ad poster image, its visual style (e.g., energetic, luxurious, minimalist), the product name, and the slogan. Based on this, write a short, punchy, and enticing Instagram caption (max 25 words). The caption's tone MUST match the poster's visual mood. Provide only the caption text, without any labels like 'Caption:'. End with 3-5 relevant hashtags."
        }
    });
    return response.text.trim().replace(/["*]/g, '');
};

export const suggestVisualElements = async (productImage: ImageData, elementType: 'foreground' | 'background'): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

    const instruction = elementType === 'foreground'
        ? "Suggest 3 small, dynamic visual elements for the foreground to make an ad poster more interesting (e.g., 'splashes of milk with motion blur', 'levitating coffee beans', 'glowing neon lines')."
        : "Suggest 3 creative, atmospheric background settings for a professional product ad poster (e.g., 'on a rustic wooden table with coffee beans', 'in a minimalist studio with soft shadows', 'on a tropical beach at sunset').";
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: `Analyze the product in this image. ${instruction}` },
                fileToGenerativePart(productImage.base64, productImage.mimeType)
            ]
        }],
        config: {
            systemInstruction: "You are a creative director. Respond ONLY with a comma-separated list of your suggestions in Indonesian."
        }
    });
    return response.text.trim();
};

export const generatePoster = async (
    baseImage: { base64: string; mimeType: string },
    details: {
        productName: string;
        slogan: string;
        cta: string;
        shootAngle: string;
        background: string;
        foreground: string;
        typographyStyle: string;
        lensEffect: string;
        model: string;
    },
    brandIdentity: BrandIdentity | null,
    variationInstruction: string // New parameter for variations
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

    let prompt = `You are an elite-level AI Graphic Designer, Photographer, and Typographer combined. Your task is to create a complete, ready-to-post advertisement poster from a single command. The final image MUST be in a **vertical 9:16 aspect ratio**, perfect for social media stories.

**CRITICAL MISSION:** You MUST generate the image AND render the specified text onto it in a single step. The result must be a photorealistic, dynamic, and visually stunning ad poster.

**TEXT CONTENT & TYPOGRAPHY (MANDATORY):**
-   **Top Area (Product Name):** "${details.productName}"
-   **Below Name (Slogan):** "${details.slogan}"
-   **Bottom Area (CTA):** "${details.cta}"
-   **Typography Style (STRICTLY ADHERE):** The Product Name and Slogan MUST be rendered in a **${details.typographyStyle}** style. For example, if '3D bold gradient headline' is specified, the text must have a clear 3D effect, gradients, and outlines. It must 'pop' from the image. The CTA must be smaller and in a clean, legible font.
-   **Legibility is PARAMOUNT.** All text must be perfectly readable. Use drop shadows, outlines, or a subtle scrim if needed.

**SCENE & COMPOSITION DIRECTIVES:**
-   **Product Focus:** The uploaded product image is the hero. Place it centrally and integrate it seamlessly. Do not alter the product itself.
-   **Scene:** Build a rich, layered scene using this background description: "${details.background}" and these foreground elements: "${details.foreground}". Foreground elements should have motion blur for dynamism.
-   **Lens & Mood:** Apply this lens effect to set the mood: **${details.lensEffect}**.
-   **Model:** If specified, include a model matching this description: "${details.model || 'No model requested.'}".
-   **Creative Instruction & Angle:** For this specific image, you MUST follow this core creative directive: "**${variationInstruction}**". This instruction dictates the camera angle and the overall artistic direction.

The final composition must be balanced, with text and visuals working together in harmony.
`;

    prompt = applyBrandIdentityToPrompt(prompt, brandIdentity);
    
    const parts = [
        { text: prompt },
        fileToGenerativePart(baseImage.base64, baseImage.mimeType)
    ];
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};

export const changeImageBackground = async (
    productImage: { base64: string; mimeType: string },
    backgroundPrompt: string
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const prompt = `Carefully analyze the provided image to identify the main subject. Do not change the subject. Replace the original background with a new one based on this description: '${backgroundPrompt}'. The final image should be photorealistic and seamlessly blended.`;

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{
            parts: [
                { text: prompt },
                fileToGenerativePart(productImage.base64, productImage.mimeType)
            ]
        }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};

export const suggestBackgrounds = async (productImage: ImageData): Promise<SuggestedTheme[]> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: "Analyze the product in this image. Suggest 5 creative and distinct background descriptions for a professional product photoshoot. The descriptions should be suitable for an AI image generator prompt." },
                fileToGenerativePart(productImage.base64, productImage.mimeType)
            ]
        }],
        config: {
            systemInstruction: "You are an expert creative director for product photography. Analyze the product in the provided image and generate 5 distinct, creative, and visually appealing background ideas. For each idea, provide a short, catchy title (in English) and a detailed 'description' (in English) that can be used as a prompt for an AI background generator. The description should be descriptive and imaginative. Respond ONLY with a valid JSON array of objects, where each object has a 'title' (string) and a 'description' (string) key.",
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        "title": { "type": Type.STRING },
                        "description": { "type": Type.STRING }
                    },
                    required: ["title", "description"]
                }
            }
        }
    });

    try {
        return JSON.parse(response.text);
    } catch (e) {
        console.error("Failed to parse JSON from suggestBackgrounds:", e, "Raw response:", response.text);
        throw new Error("The model returned an invalid format for background suggestions. Please try again.");
    }
};

// Fix: Update suggestThemes to return grounding sources from Google Search results.
export const suggestThemes = async (productCategory: string): Promise<{ themes: SuggestedTheme[]; sources: GroundingSource[] }> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Based on current visual trends for e-commerce, suggest 5 creative and distinct photography themes for the product category: "${productCategory}".`,
        config: {
            tools: [{googleSearch: {}}],
            systemInstruction: "You are an expert creative director and market trend analyst. Based on real-time search trends, generate 5 distinct, trending, and visually appealing photo themes for the given product category. For each theme, provide a short, catchy title and a one-sentence description of the aesthetic. Respond ONLY with a valid JSON array of objects, where each object has a \"title\" (string) and a \"description\" (string) key. All text should be in English.",
        }
    });

    const sources: GroundingSource[] = response.candidates?.[0]?.groundingMetadata?.groundingChunks
        ?.map((chunk: any) => chunk.web)
        .filter((web: any) => web && web.uri) || [];

    let jsonString = response.text.trim();
    // BUG FIX: Replaced brittle substring logic with a more robust regex to extract JSON.
    const match = jsonString.match(/(\[[\s\S]*\])/);
    if (match) {
        jsonString = match[0];
    }

    try {
        const themes = JSON.parse(jsonString);
        return { themes, sources };
    } catch (e) {
        console.error("Failed to parse JSON from suggestThemes:", e, "Raw response:", response.text);
        throw new Error("The model returned an invalid format for themes. Please try a different category or prompt.");
    }
};

export const generateCreativeScript = async (
    type: 'Jualan Produk' | 'Voice Over Formal',
    tone: string,
    input: string,
    addTags: boolean,
    brandIdentity: BrandIdentity | null
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    let systemPrompt = `Anda adalah seorang copywriter profesional. Buatlah naskah untuk ${type}.`;

    if (type === 'Jualan Produk') {
        systemPrompt += ` Naskah harus RINGKAS, padat, dan jelas, perkiraan total durasi baca maksimal 1 menit (sekitar 150 kata).`;
        systemPrompt += ` Naskah harus memiliki tone ${tone} dan mengikuti struktur (Hook, Foreshadow, Body, CTA) secara alami tanpa label.`;
    }
    
    if (brandIdentity?.voice) {
        systemPrompt += ` Jaga agar sesuai dengan suara merek ini: "${brandIdentity.voice}".`;
    }

    if (addTags) {
        systemPrompt += " SANGAT PENTING: Sisipkan tag petunjuk emosi dan arahan baca (seperti [excited], [pause], [serious tone], [storytelling], [like a salesman], [persuasive]) secara profesional ke dalam naskah untuk memandu voice actor. Untuk penekanan (emphasize), HARUS gunakan format **kata yang ditekankan**. Format tag lain harus persis seperti contoh: '[excited] Nih ya, gue kasih tau rahasianya... [pause]\\n[confident] Lo gak butuh kamera mahal buat jualan.' Pastikan tag berada di barisnya sendiri atau sebelum kalimat yang relevan.";
    } else {
        systemPrompt += " Jangan tambahkan tag petunjuk emosi [seperti ini] atau **penekanan seperti ini**.";
    }

    const userQuery = `Buatkan naskah berdasarkan deskripsi ini: "${input}"`;

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userQuery,
        config: {
            systemInstruction: systemPrompt
        }
    });
    return response.text.trim();
};

export const analyzeAndTagScript = async (text: string): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const systemPrompt = "Anda adalah seorang voice director. Tugas Anda adalah membaca naskah yang ada dan menyisipkan tag petunjuk emosi dan arahan baca (seperti [excited], [pause], [serious tone], [storytelling], [like a salesman], [persuasive]) secara profesional ke dalam naskah untuk memandu voice actor. JANGAN mengubah naskah aslinya, hanya tambahkan tag. Untuk penekanan (emphasize), HARUS gunakan format **kata yang ditekankan**. Format tag lain harus persis seperti contoh: '[excited] Nih ya, gue kasih tau rahasianya... [pause]\\n[confident] Lo gak butuh kamera mahal buat jualan.'";
    const userQuery = `Analisis dan tambahkan tag ke naskah ini:\n\n"${text}"`;
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userQuery,
        config: {
            systemInstruction: systemPrompt
        }
    });
    return response.text.trim();
};

export const translateScript = async (text: string, lang: string): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const systemPrompt = `Anda adalah penerjemah ahli. Terjemahkan teks berikut ke dalam bahasa ${lang} secara akurat dan alami. JANGAN sertakan tag petunjuk [seperti ini] atau **penekanan** dalam terjemahan.`;
    const userQuery = `Teks untuk diterjemahkan:\n\n"${text}"`;

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userQuery,
        config: {
            systemInstruction: systemPrompt
        }
    });
    return response.text.trim();
};

export const generateSpeech = async (
    text: string, 
    voice: string, 
    options: { stylePrompt: string }
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const fullText = options.stylePrompt ? `${options.stylePrompt}: ${text}` : text;

    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: fullText }] }],
        config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
                voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: voice },
                },
            },
        },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
        throw new Error("No audio data returned from API.");
    }
    return base64Audio;
};

export const generateCampaignBrief = async (
    productImage: { base64: string; mimeType: string },
    description: string,
    platforms: Platform[],
    brandIdentity: BrandIdentity | null
): Promise<{ 
    platform: Platform; 
    imagePrompt?: string; 
    videoPrompt?: string; 
    headline: string; 
    short_description: string; 
    caption: string; 
}[]> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    let userQuery = `Product Description: "${description}"\nTarget Platforms: ${platforms.join(', ')}`;
    userQuery = applyBrandIdentityToPrompt(userQuery, brandIdentity);

    const platformDetails: { [key in Platform]: string } = {
        instagram_post: "Instagram Post (square 1:1 aspect ratio, visually striking, engaging still image)",
        instagram_story: "Instagram Story (vertical 9:16 aspect ratio, immersive, often with space for text overlays, still image)",
        facebook_ad: "Facebook Ad (landscape 1.91:1 aspect ratio, clear call-to-action, optimized for feed scrolling, still image)",
        tiktok_video: "TikTok Video (vertical 9:16 aspect ratio, short 3-5 second video, dynamic, trendy, engaging)"
    };

    const requestedPlatforms = platforms.map(p => platformDetails[p]).join(', ');

    const systemInstruction = `You are a world-class AI creative director for a digital marketing agency.
Your task is to analyze a product image and description to create a complete social media campaign brief.
For EACH of the requested platforms (${requestedPlatforms}), you must generate:

1.  **A creative prompt**:
    -   For **image-based platforms** (Instagram, Facebook), provide a detailed **imagePrompt** (in English) for an AI image generator. The prompt MUST specify the exact composition, style, and aspect ratio required for that specific platform. The goal is a photorealistic, high-end commercial photo that incorporates the original product seamlessly.
    -   For **video-based platforms** (TikTok), provide a detailed **videoPrompt** (in English) for an AI image-to-video generator. The prompt must describe a short, cinematic animation of the image (3-5 seconds), including camera movement, visual effects, and mood suitable for that platform.
2.  **A catchy Headline (in English)**. This should be short and punchy (3-7 words).
3.  **A short Description (in English)**. A single sentence to elaborate on the headline.
4.  **An engaging full Caption (in Indonesian)** tailored to the audience and style of that platform. For TikTok, suggest trending sounds or music. The caption must be compelling and include relevant hashtags. It must adhere to the brand's voice if provided.

You MUST respond ONLY with a valid JSON array. Each object in the array represents a platform and MUST contain "platform", "headline", "short_description", "caption", and either "imagePrompt" or "videoPrompt".`;
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
            parts: [
                { text: userQuery },
                fileToGenerativePart(productImage.base64, productImage.mimeType)
            ]
        }],
        config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        "platform": { "type": Type.STRING, "enum": platforms },
                        "imagePrompt": { "type": Type.STRING },
                        "videoPrompt": { "type": Type.STRING },
                        "headline": { "type": Type.STRING },
                        "short_description": { "type": Type.STRING },
                        "caption": { "type": Type.STRING }
                    },
                    required: ["platform", "headline", "short_description", "caption"]
                }
            }
        }
    });

    return JSON.parse(response.text);
};

export const generateCampaignImageWithText = async (
    baseImage: { base64: string; mimeType: string },
    headline: string,
    description: string,
    platform: Platform,
    brandIdentity: BrandIdentity | null
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

    const platformContext = {
        instagram_post: "an Instagram Post (1:1 ratio)",
        instagram_story: "an Instagram Story (9:16 ratio)",
        facebook_ad: "a Facebook Ad (1.91:1 ratio)",
        tiktok_video: "a TikTok Video (9:16 ratio)"
    }[platform];

    let prompt = `You are an elite-level AI Graphic Designer and Typographer, tasked with adding text to a pre-existing image for a high-end social media ad creative for ${platformContext}. Your work must be indistinguishable from that of a professional human designer.

**CORE MISSION: Treat text as a primary graphical element, not just an overlay. Integrate it artistically.**

**NON-NEGOTIABLE DIRECTIVES:**

1.  **IMAGE INTEGRITY:** You MUST NOT change, alter, or regenerate the original image. Your ONLY task is to add the specified text on top of it.

2.  **TEXT CONTENT:**
    *   **Headline:** "${headline}"
    *   **Description:** "${description}" (Use the full description or a key, concise phrase from it).

3.  **TYPOGRAPHIC HIERARCHY & STYLE (MOST CRITICAL RULE):**
    *   **Headline Dominance:** The headline ("${headline}") is the hero. Render it in a **bold, impactful, and stylized font**. It MUST have complex styling to make it 'pop' and feel integrated. Use techniques like a **subtle gradient, a thick inner outline, and a heavy drop shadow** to lift it from the background.
    *   **Description Subtlety:** The description ("${description}") must be in a clean, legible, and complementary font, significantly smaller than the headline. It should also have a simple outline or drop shadow for readability but should not compete with the headline.
    *   **Artistic Font Selection:** You MUST use your expertise as a top-tier graphic designer to select the most appropriate font styles (e.g., bold sans-serif, elegant script, modern slab-serif) that perfectly match the mood of the image and the brand.

4.  **LEGIBILITY IS PARAMOUNT:**
    *   The text MUST be perfectly legible against any background. You are REQUIRED to use effects like **drop shadows, outer glows, or outlines**. If the background is very busy, you may place the text within a subtle, semi-transparent container (a 'scrim') to ensure it stands out.

5.  **INTELLIGENT COMPOSITION:**
    *   Analyze the image's composition, including negative space, subject focus, and leading lines. Place the text in the most aesthetically pleasing and effective location. Avoid covering crucial parts of the subject. The final result must look balanced and professional.`;

    // Apply brand identity to the prompt
    prompt = applyBrandIdentityToPrompt(prompt, brandIdentity);
    
    const parts = [
        { text: prompt },
        fileToGenerativePart(baseImage.base64, baseImage.mimeType)
    ];
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};

// Internal, non-exported function to generate the 4 distinct variation prompts.
const getHeadshotPrompts = (stylePrompt: string): string[] => {
    const basePrompt = `Analyze the person in the reference photo. Generate a completely new, photorealistic headshot of this specific person, placing them in the scene described by the style prompt below.
    
    **CRITICAL INSTRUCTIONS:**
    1.  **Preserve Identity:** You MUST maintain the person's exact facial features, hair, and overall likeness from the reference image. Do NOT change their identity.
    2.  **Generate Anew:** You MUST generate a completely new image. Do NOT simply edit or apply a filter to the original photo.
    3.  **Change the Scene:** You MUST replace the original background, clothing, and lighting with the new style described in the prompt.
    
    **Style Prompt:** "${stylePrompt}"`;

    return [
        // 1. Classic Interpretation
        `${basePrompt}\n- Variation Instruction: This is the primary, classic interpretation. Generate the image that most faithfully represents the style prompt.`,
        // 2. Outfit Variation
        `${basePrompt}\n- Variation Instruction: For this version, you MUST use a different but stylistically appropriate outfit than what might be literally described. For example, if 'sweater' is mentioned, try a 'cardigan' or 'light jacket'. The goal is clothing variety.`,
        // 3. Composition Variation
        `${basePrompt}\n- Variation Instruction: For this version, significantly change the composition. Use a different pose, a distinct facial expression (e.g., looking away, laughing, serious), and a more dynamic camera angle (e.g., from above, from the side).`,
        // 4. Artistic Interpretation
        `${basePrompt}\n- Variation Instruction: For this version, take an artistic approach. Use dramatic, cinematic lighting (like strong backlighting or moody shadows) and a more creative color grade to evoke a powerful emotion or atmosphere.`,
    ];
};

// Internal, non-exported function for a single image generation call.
const generateSingleHeadshotImage = async (prompt: string, referenceImage: ImageData): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const parts = [
        { text: prompt },
        fileToGenerativePart(referenceImage.base64, referenceImage.mimeType),
    ];

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts }],
        config: {
            responseModalities: [Modality.IMAGE],
        },
    });
    return extractImageData(response);
};


// New function for retrying a single failed image.
export const generateSingleHeadshot = async (
    referenceImage: ImageData,
    stylePrompt: string,
    index: number
): Promise<string> => {
    const prompts = getHeadshotPrompts(stylePrompt);
    if (index < 0 || index >= prompts.length) {
        throw new Error("Invalid variation index.");
    }
    const prompt = prompts[index];
    return generateSingleHeadshotImage(prompt, referenceImage);
};


// Updated function to generate all 4 shots and return settled promises.
export const generateHeadshots = async (
    referenceImage: ImageData,
    stylePrompt: string
): Promise<PromiseSettledResult<string>[]> => {
    const prompts = getHeadshotPrompts(stylePrompt);
    const generationPromises = prompts.map(prompt => generateSingleHeadshotImage(prompt, referenceImage));
    return Promise.allSettled(generationPromises);
};

// --- AI Hair Stylist Service ---

const HAIRSTYLE_VIEWS = [
    "from a clear front view, facing the camera directly",
    "from a right side profile view, showing the person's right ear and the right side of their face",
    "from a left side profile view, showing the person's left ear and the left side of their face",
    "from the back, showing the entire hairstyle from behind",
];

// Internal function for a single image generation.
const generateSingleHairstyleView = async (
    subjectImage: ImageData,
    hairstyle: string,
    hairColor: string,
    viewInstruction: string
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const prompt = `Re-imagine the person in the provided photo with a completely new hairstyle. Show the hairstyle ${viewInstruction}.

    **Hairstyle Details:**
    - Style: "${hairstyle}"
    - Color: "${hairColor}"

    **CRITICAL INSTRUCTIONS:**
    1.  **ONLY CHANGE THE HAIR.** The subject's face, features, expression, clothing, and the background MUST remain exactly as they are in the original photo.
    2.  The new hairstyle must look photorealistic and blend seamlessly with the original image.
    3.  Do not add any text or watermarks. The result should be a clean, edited photograph.`;

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{
            parts: [
                { text: prompt },
                fileToGenerativePart(subjectImage.base64, subjectImage.mimeType)
            ]
        }],
        config: {
            responseModalities: [Modality.IMAGE]
        }
    });

    return extractImageData(response);
};

// New function for generating all 4 views.
export const generateHairstyles = async (
    subjectImage: ImageData,
    hairstyle: string,
    hairColor: string
): Promise<PromiseSettledResult<string>[]> => {
    const generationPromises = HAIRSTYLE_VIEWS.map(view =>
        generateSingleHairstyleView(subjectImage, hairstyle, hairColor, view)
    );
    return Promise.allSettled(generationPromises);
};

// New function for retrying a single failed view.
export const generateSingleHairstyle = async (
    subjectImage: ImageData,
    hairstyle: string,
    hairColor: string,
    viewIndex: number
): Promise<string> => {
    if (viewIndex < 0 || viewIndex >= HAIRSTYLE_VIEWS.length) {
        throw new Error("Invalid view index.");
    }
    const viewInstruction = HAIRSTYLE_VIEWS[viewIndex];
    return generateSingleHairstyleView(subjectImage, hairstyle, hairColor, viewInstruction);
};

// --- AI Style Transfer Service ---
export const transferImageStyle = async (
    subjectImage: ImageData, 
    referenceImage: ImageData,
    onProgress: (message: string) => void
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

    // ===== LANGKAH 1: ANALISIS GAMBAR REFERENSI (IMAGE-TO-TEXT) =====
    onProgress('Langkah 1/2: Menganalisa gaya foto...');
    
    const analysisResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
          parts: [
            { text: "Describe this image in detail for an AI image generator. Focus on theme, style, subject's pose, clothing, camera angle, lighting, background, and mood. CRITICAL: Do NOT describe the person's face, identity, or hair style." },
            fileToGenerativePart(referenceImage.base64, referenceImage.mimeType)
          ]
        }],
    });
    
    const stylePrompt = analysisResponse.text;
    if (!stylePrompt || stylePrompt.trim().length === 0) {
        throw new Error("Gagal menganalisa gambar referensi. AI tidak memberikan deskripsi gaya.");
    }
      
    // ===== LANGKAH 2: HASILKAN GAMBAR AKHIR (TEXT+IMAGE-TO-IMAGE) =====
    onProgress('Langkah 2/2: Menciptakan gambar baru...');

    const generationResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{
          parts: [
            { text: `Create a new image based on this detailed description: "${stylePrompt}". CRITICAL INSTRUCTIONS: The main subject MUST be the person from the provided image. You MUST preserve the subject's original hair style from their photo. Replace any described person in the prompt with the person from the image, but apply the described clothing, background, and overall style.` },
            fileToGenerativePart(subjectImage.base64, subjectImage.mimeType)
          ]
        }],
        config: {
          responseModalities: [Modality.IMAGE]
        },
    });
      
    return extractImageData(generationResponse);
};


// --- AI Food Stylist Service ---
const generateSingleFoodShot = async (prompt: string, foodImage: ImageData, compositionImage: ImageData | null): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    const parts = [{ text: prompt }, fileToGenerativePart(foodImage.base64, foodImage.mimeType)];
    if (compositionImage) {
        parts.push(fileToGenerativePart(compositionImage.base64, compositionImage.mimeType));
    }

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts }],
        config: {
            responseModalities: [Modality.IMAGE],
        },
    });
    return extractImageData(response);
}

export const generateFoodShots = (
    foodImage: ImageData,
    compositionImage: ImageData | null,
    selectedTheme: string | null
): Promise<PromiseSettledResult<string>[]> => {
    const stylesAndAngles = [
        'Top-Down Flat Lay',
        'Classic 45-Degree Angle',
        'Dynamic Action Shot (e.g., pouring, steam)',
        'Over the Shoulder Shot',
        'Cinematic Wide Shot with Environment',
        'Minimalist Studio Shot (Clean Background)'
    ];

    const generationPromises = stylesAndAngles.map(style => {
        let prompt: string;
        let finalPrompt: string;

        if (compositionImage) {
            prompt = `IMPORTANT: Your task is to place the food from the first image into the exact scene of the second image. The final output MUST perfectly replicate the composition, camera angle, and lighting from the second uploaded image. The setting and photographic style must be identical. The food from the first image is the new subject, but it must be integrated photorealistically into the replicated scene.`;
            if (selectedTheme) {
                prompt += ` The overall mood should have a '${selectedTheme}' feel.`;
            }
            // Title for this mode is less important as it copies composition
            finalPrompt = prompt;
        } else {
            prompt = `Create a professional, esthetic photograph featuring the exact food from the uploaded image. The overall setting is '${selectedTheme || 'general food photography'}'. The specific photographic style is a '${style}'. The image must be high quality, sharp focus, with beautiful lighting and cinematic composition suitable for that style.`;
            finalPrompt = prompt;
        }
        
        return generateSingleFoodShot(finalPrompt, foodImage, compositionImage);
    });
    
    return Promise.allSettled(generationPromises);
}