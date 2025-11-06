// Fix: Resolve conflicting 'aistudio' declarations by augmenting the global AIStudio interface
// and ensuring Window.aistudio uses this merged type.
declare global {
  interface AIStudio {
    hasSelectedApiKey: () => Promise<boolean>;
    openSelectKey: () => Promise<void>;
  }

  interface Window {
    // Fix: Added 'readonly' modifier to `aistudio` to resolve declaration conflict.
    readonly aistudio: AIStudio;
    JSZip: any;
    lamejs: any;
  }
}

export type Tab = 'product' | 'background' | 'vto' | 'fashion' | 'combine-text' | 'voice' | 'brand' | 'campaign' | 'headshot' | 'food' | 'style-transfer' | 'hairstyle' | 'poster';

export interface ImageData {
  base64: string;
  mimeType: string;
  name: string;
}

export interface GeneratedIdea {
  title: string;
  prompt: string;
}

export interface GeneratedImageResult {
  id: number;
  title:string;
  prompt: string;
  imageUrl?: string;
  isLoading: boolean;
  isUpscaling?: boolean;
  error?: string;
}

export interface SuggestedTheme {
  title: string;
  description: string;
}

export interface GroundingSource {
    uri: string;
    title: string;
}

export interface ToastMessage {
    id: number;
    message: string;
    type: 'success' | 'error' | 'info';
}

export interface BrandIdentity {
    logo: ImageData | null;
    primaryColor: string;
    secondaryColor: string;
    voice: string;
    primaryFont: string;
    secondaryFont: string;
    assets: ImageData[];
}

export type Platform = 'instagram_post' | 'instagram_story' | 'facebook_ad' | 'tiktok_video';

export interface CampaignAsset {
  platform: Platform;
  imageUrl?: string;
  videoUrl?: string;
  headline: string;
  short_description: string;
  caption: string;
  imagePrompt?: string;
  videoPrompt?: string;
  isLoading: boolean;
  isUpscaling?: boolean;
  error?: string;
}
export type CampaignResult = Partial<Record<Platform, CampaignAsset>>;