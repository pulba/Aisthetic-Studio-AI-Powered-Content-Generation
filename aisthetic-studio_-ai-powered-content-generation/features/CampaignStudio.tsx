import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { ImageUploader } from '../components/ImageUploader';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { Accordion } from '../components/Accordion';
import { useNotification } from '../contexts/NotificationContext';
import { useBrand } from '../contexts/BrandContext';
import {
    generateProductDescription,
    generateCampaignBrief,
    generateImageFromPrompt,
    upscaleImage,
    generateCampaignImageWithText,
    generateVideoFromImage,
    validateApiKey,
} from '../services/geminiService';
import { Modal } from '../components/Modal';
import type { ImageData, Platform, CampaignResult, CampaignAsset } from '../types';

const PLATFORMS_CONFIG: { id: Platform; name: string; icon: React.ReactNode }[] = [
    { id: 'instagram_post', name: 'Instagram Post', icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg> },
    { id: 'instagram_story', name: 'Instagram Story', icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg> },
    { id: 'facebook_ad', name: 'Facebook Ad', icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg> },
    { id: 'tiktok_video', name: 'TikTok Video', icon: <Icon name="video" size={18} /> },
];

interface CreativeCardProps {
    asset: CampaignAsset;
    onClick: () => void;
}

const CreativeCard: React.FC<CreativeCardProps> = ({ asset, onClick }) => {
    return (
         <button 
            onClick={onClick}
            className="relative aspect-[9/16] sm:aspect-[2/3] w-52 sm:w-64 flex-shrink-0 overflow-hidden rounded-3xl shadow-lg bg-slate-200 dark:bg-slate-700 group transition-transform duration-300 ease-in-out hover:-translate-y-2"
        >
            {asset.isLoading && !asset.imageUrl && !asset.videoUrl && (
                <div className="w-full h-full flex items-center justify-center">
                    <Loader />
                </div>
            )}
            {asset.error && (
                <div className="w-full h-full flex items-center justify-center p-4">
                    <p className="text-xs text-red-600 dark:text-red-400 text-center font-semibold">{asset.error}</p>
                </div>
            )}
            {asset.videoUrl && (
                <video src={asset.videoUrl} autoPlay loop muted playsInline className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
            )}
            {asset.imageUrl && (
                <img src={asset.imageUrl} alt={asset.headline} className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent"></div>
            <div className="absolute top-4 left-4 p-1.5 bg-black/40 rounded-full backdrop-blur-sm">
                 {asset.platform === 'tiktok_video' ? <Icon name="video" className="text-white" size={16} /> : PLATFORMS_CONFIG.find(p => p.id === asset.platform)?.icon}
            </div>
            <div className="absolute bottom-0 left-0 right-0 p-6 text-white text-left">
                {asset.isLoading ? (
                    <div className="space-y-3 animate-pulse">
                        <div className="h-6 bg-white/30 rounded w-3/4"></div>
                        <div className="h-4 bg-white/30 rounded w-full"></div>
                        <div className="h-4 bg-white/30 rounded w-1/2"></div>
                    </div>
                ) : (
                    <>
                        <h3 className="text-xl sm:text-3xl font-extrabold" style={{ textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>{asset.headline}</h3>
                        <p className="mt-2 text-xs sm:text-sm text-white/90" style={{ textShadow: '0 1px 3px rgba(0,0,0,0.5)' }}>{asset.short_description}</p>
                    </>
                )}
                 <div className="mt-6 inline-block px-5 py-2 border border-white/50 rounded-full text-center text-xs font-semibold backdrop-blur-sm bg-white/10 group-hover:bg-white/20 transition-colors">
                    Explore
                </div>
            </div>
            {asset.isUpscaling && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center z-10">
                    <Loader size="md" />
                    <p className="text-white text-sm font-semibold mt-2">Upscaling...</p>
                </div>
            )}
         </button>
    );
};

interface CampaignDetailModalProps {
    asset: CampaignAsset | null;
    onClose: () => void;
    onUpscale: (asset: CampaignAsset) => void;
    onCopy: (text: string) => void;
    onDownloadWithText: (asset: CampaignAsset) => void;
    onGenerateVideo: (asset: CampaignAsset) => void;
    isTextRendering: boolean;
}

const CampaignDetailModal: React.FC<CampaignDetailModalProps> = ({ asset, onClose, onUpscale, onCopy, onDownloadWithText, onGenerateVideo, isTextRendering }) => {
    if (!asset) return null;

    const config = PLATFORMS_CONFIG.find(p => p.id === asset.platform);

    const DownloadWithOptionsButton: React.FC = () => {
        const [isOpen, setIsOpen] = useState(false);
        const wrapperRef = useRef<HTMLDivElement>(null);

        useEffect(() => {
            const handleClickOutside = (event: MouseEvent) => {
                if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                    setIsOpen(false);
                }
            };
            document.addEventListener("mousedown", handleClickOutside);
            return () => {
                document.removeEventListener("mousedown", handleClickOutside);
            };
        }, []);

        return (
            <div ref={wrapperRef} className="relative">
                <button
                    onClick={() => setIsOpen(prev => !prev)}
                    disabled={isTextRendering}
                    className="bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Download options"
                >
                    {isTextRendering ? <Loader size="sm" /> : <Icon name="download" className="h-5 w-5" />}
                </button>
                {isOpen && (
                    <div className="absolute bottom-full right-0 mb-2 w-56 bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-slate-200 dark:border-slate-700 z-10 p-1 animate-fade-in">
                        <a 
                            href={asset.imageUrl} 
                            download={`aisthetic_campaign_${asset.platform}.png`}
                            onClick={() => setIsOpen(false)}
                            className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md"
                        >
                            <Icon name="image" size={16} />
                            <span>Unduh Gambar Saja</span>
                        </a>
                         <button
                            onClick={() => { onDownloadWithText(asset); setIsOpen(false); }}
                            className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md"
                         >
                            <Icon name="type" size={16} />
                            <span>Unduh dengan Teks</span>
                         </button>
                    </div>
                )}
            </div>
        );
    }


    return (
        <Modal isOpen={!!asset} onClose={onClose} title={asset.headline}>
            <div className="space-y-4">
                 {asset.videoUrl && (
                    <video src={asset.videoUrl} controls autoPlay loop className="rounded-xl w-full" />
                )}
                {asset.imageUrl && (
                    <div className="relative group">
                        <img src={asset.imageUrl} alt={asset.headline} className="rounded-xl w-full" />
                         <div className="absolute top-3 right-3 flex gap-2">
                             <button onClick={() => onUpscale(asset)} disabled={asset.isUpscaling} className="bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Tingkatkan ke HD">
                                {asset.isUpscaling ? <Loader size="sm" /> : <Icon name="wand" className="h-5 w-5" />}
                            </button>
                             <button onClick={() => onGenerateVideo(asset)} className="bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md" title="Generate Cinematic Video">
                                <Icon name="video" className="h-5 w-5" />
                            </button>
                            <DownloadWithOptionsButton />
                        </div>
                    </div>
                )}
                 <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-slate-300 mb-2">
                        {config?.icon}
                        <span>{config?.name}</span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400">{asset.short_description}</p>
                </div>
                 <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Full Caption</label>
                    <div className="relative">
                        <textarea readOnly value={asset.caption} rows={5} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl font-mono text-xs"></textarea>
                        <button onClick={() => onCopy(asset.caption)} className="absolute top-2 right-2 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-md" title="Copy caption">
                            <Icon name="copy" size={16} />
                        </button>
                    </div>
                </div>
                 {asset.videoUrl && (
                    <a 
                        href={asset.videoUrl} 
                        download={`aisthetic_campaign_${asset.platform}.mp4`}
                        className="w-full bg-cyan-500 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-cyan-600"
                    >
                        <Icon name="download" className="w-4 h-4 mr-2"/>
                        Download Video
                    </a>
                )}
            </div>
        </Modal>
    );
};


const CampaignStudio: React.FC = () => {
    const [productImage, setProductImage] = useState<ImageData | null>(null);
    const [description, setDescription] = useState('');
    const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>(['instagram_post']);
    
    const [isGenerating, setIsGenerating] = useState(false);
    const [isDescLoading, setIsDescLoading] = useState(false);
    const [isTextRendering, setIsTextRendering] = useState(false);
    const [status, setStatus] = useState('Start New Campaign');
    
    const [results, setResults] = useState<CampaignResult>({});
    const [selectedAsset, setSelectedAsset] = useState<CampaignAsset | null>(null);
    
    const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
    const [videoModalContent, setVideoModalContent] = useState({ title: '', body: <></> });
    const [videoUrl, setVideoUrl] = useState<string | null>(null);
    
    const [openSection, setOpenSection] = useState('product-image');
    const resultsRef = useRef<HTMLDivElement>(null);
    const completedCountRef = useRef(0);
    const { addToast } = useNotification();
    const { brandIdentity } = useBrand();

    const handleToggleSection = (id: string) => {
        setOpenSection(prev => (prev === id ? '' : id));
    };

    const handlePlatformToggle = (platformId: Platform) => {
        setSelectedPlatforms(prev => 
            prev.includes(platformId) 
            ? prev.filter(p => p !== platformId)
            : [...prev, platformId]
        );
    };

    const isGenerateButtonDisabled = useMemo(() => {
        return !productImage || !description.trim() || selectedPlatforms.length === 0 || isGenerating;
    }, [productImage, description, selectedPlatforms, isGenerating]);

    const handleGenerateDescription = useCallback(async () => {
        if (!productImage) return;
        setIsDescLoading(true);
        try {
            const desc = await generateProductDescription(productImage);
            setDescription(desc);
        } catch (error: any) {
            console.error("Error generating description:", error);
            addToast(`Failed to generate description: ${error.message}`, 'error');
            setDescription("");
        } finally {
            setIsDescLoading(false);
        }
    }, [productImage, addToast]);
    
    const copyToClipboard = useCallback((text: string) => {
        navigator.clipboard.writeText(text).then(() => {
            addToast('Copied to clipboard!', 'success');
        });
    }, [addToast]);

    const handleReset = useCallback(() => {
        setProductImage(null);
        setDescription('');
        setSelectedPlatforms(['instagram_post']);
        setResults({});
        setStatus('Start New Campaign');
        setOpenSection('product-image');
    }, []);
    
    const handleUpscale = useCallback(async (asset: CampaignAsset) => {
        if (!asset.imageUrl) {
            addToast('Image not available for upscaling.', 'error');
            return;
        }
        
        const updateAsset = (update: Partial<CampaignAsset>) => {
            setResults(prev => ({ ...prev, [asset.platform]: { ...prev[asset.platform]!, ...update } }));
            setSelectedAsset(prev => prev ? { ...prev, ...update } : null);
        };

        updateAsset({ isUpscaling: true });
        
        try {
            const [header, base64Data] = asset.imageUrl.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';

            const upscaledBase64 = await upscaleImage({ base64: base64Data, mimeType }, asset.imagePrompt || '');
            updateAsset({ imageUrl: `data:image/png;base64,${upscaledBase64}`, isUpscaling: false });
            addToast(`${asset.platform} image upscaled to HD!`, 'success');
        } catch (error: any) {
            console.error(`Error upscaling image for ${asset.platform}:`, error);
            addToast(`Upscale failed: ${error.message}`, 'error');
            updateAsset({ isUpscaling: false });
        }
    }, [addToast]);

    const handleDownloadWithText = useCallback(async (asset: CampaignAsset) => {
        if (!asset.imageUrl || isTextRendering) return;

        setIsTextRendering(true);
        addToast('Menambahkan teks ke gambar Anda, harap tunggu...', 'info');

        try {
            const [header, base64Data] = asset.imageUrl.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';

            const newBase64 = await generateCampaignImageWithText(
                { base64: base64Data, mimeType },
                asset.headline,
                asset.short_description,
                asset.platform,
                brandIdentity
            );

            const link = document.createElement('a');
            link.href = `data:image/png;base64,${newBase64}`;
            link.download = `aisthetic_campaign_${asset.platform}_with_text.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            addToast('Unduhan dengan teks dimulai!', 'success');

        } catch (error: any) {
            console.error("Error generating image with text:", error);
            addToast(`Gagal menambahkan teks: ${error.message}`, 'error');
        } finally {
            setIsTextRendering(false);
        }
    }, [isTextRendering, brandIdentity, addToast]);

     const showVideoModal = useCallback((title: string, body: React.ReactElement) => {
        setVideoModalContent({ title, body });
        setIsVideoModalOpen(true);
    }, []);

    const closeVideoModal = useCallback(() => {
        setIsVideoModalOpen(false);
        if (videoUrl) {
            URL.revokeObjectURL(videoUrl);
            setVideoUrl(null);
        }
    }, [videoUrl]);

    const handleGenerateVideo = useCallback(async (asset: CampaignAsset) => {
        if (!asset.imageUrl) return;
        
        const loaderBody = (text: string, subtext = "") => (
            <div className="flex flex-col items-center gap-4 text-center">
                <Loader size="lg"/>
                <p className="text-slate-600 dark:text-slate-300 font-semibold">{text}</p>
                {subtext && <p className="text-sm text-slate-500 dark:text-slate-400">{subtext}</p>}
            </div>
        );

        showVideoModal('🎬 Generate Cinematic Video', loaderBody('Checking API key status...'));
        
        try {
            if (!(await window.aistudio.hasSelectedApiKey())) {
                 const apiKeySelectionBody = (
                    <div className="text-center">
                        <p className="mb-4 text-slate-600 dark:text-slate-400">
                           Video generation requires a Gemini API key. Please select a project with an enabled API key to proceed.
                        </p>
                         <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-500 hover:underline mb-6 block">Learn more about billing.</a>
                        <button
                            onClick={async () => {
                                await window.aistudio.openSelectKey();
                                closeVideoModal();
                                addToast('API Key selected. Please try generating the video again.', 'info');
                            }}
                            className="w-full bg-cyan-500 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-cyan-600 focus:ring-4 focus:ring-cyan-500/50"
                        >
                            Select API Key
                        </button>
                    </div>
                );
                showVideoModal('API Key Required', apiKeySelectionBody);
                return;
            }

            showVideoModal('🎬 Generate Cinematic Video', loaderBody('Validating API key...'));
            const validation = await validateApiKey();

            if (!validation.valid) {
                const validationErrorBody = (
                    <div className="text-center">
                        <p className="mb-4 text-red-600 dark:text-red-400">{validation.message}</p>
                        <button
                            onClick={async () => {
                                await window.aistudio.openSelectKey();
                                closeVideoModal();
                                addToast('API Key selection updated. Please try generating the video again.', 'info');
                            }}
                            className="w-full bg-cyan-500 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-cyan-600 focus:ring-4 focus:ring-cyan-500/50"
                        >
                            Select a Different API Key
                        </button>
                    </div>
                );
                showVideoModal('API Key Validation Failed', validationErrorBody);
                return;
            }
            
            const onProgress = (message: string) => {
                showVideoModal('🎬 Generate Cinematic Video', loaderBody(message, 'This can take a minute or two. Please wait!'));
            };
            
            const newVideoUrl = await generateVideoFromImage(asset.imageUrl, asset.short_description, asset.headline, onProgress);
            setVideoUrl(newVideoUrl);
            
            const videoBody = (
                <div>
                    <video controls autoPlay loop src={newVideoUrl} className="w-full rounded-xl mb-4" />
                     <a 
                        href={newVideoUrl} 
                        download={`aisthetic_video_${asset.headline.replace(/\s+/g, '_')}.mp4`}
                        className="w-full bg-cyan-500 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-cyan-600 focus:ring-4 focus:ring-cyan-500/50"
                    >
                        <Icon name="download" className="w-4 h-4 mr-2"/>
                        Download Video
                    </a>
                </div>
            );
            showVideoModal('🎬 Video Generation Complete!', videoBody);

        } catch (error: any) {
            console.error('Error generating video:', error);
            const errorMessage = error.message || 'Failed to create video. Please try again.';
            addToast(errorMessage, 'error');
            closeVideoModal();
        }
    }, [addToast, showVideoModal, closeVideoModal]);

    const handleGenerate = useCallback(async () => {
        if (!productImage || !description.trim() || selectedPlatforms.length === 0) return;
        setIsGenerating(true);
        setStatus('Generating creative brief...');
        completedCountRef.current = 0;
        
        const initialResults: CampaignResult = {};
        selectedPlatforms.forEach(p => {
            initialResults[p] = { 
                platform: p, 
                isLoading: true, 
                caption: '',
                headline: 'Generating...', 
                short_description: 'AI is thinking of a great concept for this platform.' 
            };
        });
        setResults(initialResults);

        if (window.innerWidth < 1024) { 
            setTimeout(() => {
                resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
        }

        try {
            const brief = await generateCampaignBrief(productImage, description, selectedPlatforms, brandIdentity);
            setStatus(`Creating asset 1 of ${brief.length}...`);

            setResults(prev => {
                const updated = { ...prev };
                brief.forEach(item => {
                    if (updated[item.platform]) {
                        updated[item.platform] = { ...updated[item.platform]!, ...item };
                    }
                });
                return updated;
            });
            
            const generationPromises = brief.map(item => {
                if (item.platform === 'tiktok_video') {
                    return generateVideoFromImage(
                        `data:${productImage.mimeType};base64,${productImage.base64}`,
                        item.short_description,
                        item.headline,
                        (msg) => setStatus(`TikTok: ${msg}`),
                        item.videoPrompt
                    ).then(url => ({ platform: item.platform, videoUrl: url }))
                     .catch(err => ({ platform: item.platform, error: err }));
                }
                return generateImageFromPrompt(item.imagePrompt!, productImage, null)
                    .then(base64 => ({ platform: item.platform, imageUrl: `data:image/png;base64,${base64}` }))
                    .catch(err => ({ platform: item.platform, error: err }));
            });
            
            for (let i = 0; i < generationPromises.length; i++) {
                const result = await generationPromises[i];
                completedCountRef.current++;
                setStatus(`Creating asset ${completedCountRef.current + 1} of ${brief.length}...`);
                
                // Fix: Use type guarding with the 'in' operator to safely check for the 'error' property on the union type.
                if ('error' in result) {
                    console.error(`Error generating for ${result.platform}`, result.error);
                    setResults(prev => ({
                        ...prev,
                        [result.platform]: { ...prev[result.platform]!, error: (result.error as Error).message || 'Failed.', isLoading: false }
                    }));
                } else {
                    setResults(prev => ({
                        ...prev,
                        [result.platform]: { ...prev[result.platform]!, ...result, isLoading: false }
                    }));
                }
            }

        } catch (error: any) {
            console.error("Error during campaign generation:", error);
            addToast(`Brief generation failed: ${error.message}`, 'error');
            setResults({});
        } finally {
            setIsGenerating(false);
            setStatus('Generate Campaign');
        }
    }, [productImage, description, selectedPlatforms, brandIdentity, addToast]);
    
    const renderedResults = useMemo(() => Object.values(results).filter((asset): asset is CampaignAsset => !!asset).sort((a,b) => PLATFORMS_CONFIG.findIndex(p => p.id === a.platform) - PLATFORMS_CONFIG.findIndex(p => p.id === b.platform)), [results]);

    const ActiveForm = () => (
         <div className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-lg border border-slate-200/80 dark:border-slate-800/80 rounded-3xl shadow-2xl shadow-slate-600/10 dark:shadow-black/20 p-6 w-full lg:w-1/3 lg:max-w-md flex-shrink-0 self-start">
            <div className="flex flex-col">
                 <Accordion
                    id="product-image"
                    title="1. Upload Product Image"
                    isOpen={openSection === 'product-image'}
                    onToggle={handleToggleSection}
                 >
                    <ImageUploader id="product-image-cs" onImageUpload={(img) => {
                        setProductImage(img);
                        if (img) handleToggleSection('product-desc');
                    }} iconName="box" label="Upload Product" />
                 </Accordion>
                 <Accordion
                    id="product-desc"
                    title="2. Product Description"
                    isOpen={openSection === 'product-desc'}
                    onToggle={handleToggleSection}
                 >
                    <div className="flex justify-end mb-2">
                         <button onClick={handleGenerateDescription} disabled={!productImage || isDescLoading} className="bg-cyan-50 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300 text-xs font-bold py-1 px-3 rounded-full flex items-center hover:bg-cyan-100 dark:hover:bg-cyan-500/30 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed dark:disabled:bg-slate-700 dark:disabled:text-slate-500">
                            {isDescLoading ? <Loader size="sm" /> : <>✨ Auto-generate</>}
                        </button>
                    </div>
                    <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 transition dark:placeholder-slate-400" placeholder="e.g., Waterproof smartwatch with GPS..."></textarea>
                 </Accordion>
                  <Accordion
                    id="platforms"
                    title="3. Select Platforms"
                    isOpen={openSection === 'platforms'}
                    onToggle={handleToggleSection}
                 >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {Object.values(PLATFORMS_CONFIG).map(p => (
                            <button
                                key={p.id}
                                onClick={() => handlePlatformToggle(p.id)}
                                className={`p-3 text-left rounded-xl border-2 transition-all ${selectedPlatforms.includes(p.id) ? 'border-cyan-500 bg-cyan-500/10' : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50 hover:border-slate-400 dark:hover:border-slate-500'}`}
                            >
                                <div className="flex items-center">
                                    <div className={`w-5 h-5 rounded-md flex items-center justify-center mr-3 border ${selectedPlatforms.includes(p.id) ? 'bg-cyan-500 border-cyan-500' : 'bg-white dark:bg-slate-700 border-slate-400 dark:border-slate-500'}`}>
                                        {selectedPlatforms.includes(p.id) && <Icon name="check" size={14} className="text-white" />}
                                    </div>
                                    <span className={`font-bold ${selectedPlatforms.includes(p.id) ? 'text-cyan-800 dark:text-cyan-200' : 'text-slate-700 dark:text-slate-200'}`}>{p.name}</span>
                                </div>
                            </button>
                        ))}
                    </div>
                 </Accordion>
            </div>
             <button onClick={handleGenerate} disabled={isGenerateButtonDisabled} className="w-full bg-cyan-500 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center text-lg hover:bg-cyan-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed focus:ring-4 focus:ring-cyan-500/50 transition-all duration-200 shadow-lg shadow-cyan-500/30 mt-6">
                {isGenerating ? <><Loader /> <span className="ml-3">{status}</span></> : <><Icon name="zap" className="w-5 h-5 mr-2" /><span>Generate Campaign</span></>}
            </button>
        </div>
    );

    return (
      <>
        <main className="flex flex-col lg:flex-row gap-8">
            { renderedResults.length === 0 && <ActiveForm /> }

            <div className="flex-grow" ref={resultsRef}>
                 {renderedResults.length > 0 ? (
                    <div className="animate-fade-in">
                        <header className="text-center mb-10">
                            <Icon name="zap" className="mx-auto w-12 h-12 text-slate-400 dark:text-slate-500" />
                            <h2 className="text-3xl font-extrabold text-slate-900 dark:text-slate-50 mt-4">Your Campaign is Ready!</h2>
                            <p className="text-slate-500 dark:text-slate-400 mt-2 max-w-lg mx-auto">Here is a series of creatives for your campaign. Click any card to see details, copy the caption, or download.</p>
                        </header>
                         <div className="flex gap-6 pb-4 -mx-4 px-4 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                            {renderedResults.map((asset, i) => (
                               <CreativeCard 
                                 key={i} 
                                 asset={asset} 
                                 onClick={() => setSelectedAsset(asset)}
                               />
                            ))}
                        </div>
                        <div className="text-center mt-10">
                            <button onClick={handleReset} className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100 font-bold py-3 px-6 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-all focus:ring-4 focus:ring-slate-300/50 flex items-center justify-center gap-2">
                                <Icon name="zap" size={18} />
                                <span>Start New Campaign</span>
                            </button>
                        </div>
                    </div>
                 ) : (
                    !isGenerating && (
                         <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400 p-8 bg-white/50 dark:bg-slate-800/20 rounded-3xl border-2 border-dashed border-slate-300 dark:border-slate-700">
                            <Icon name="image" className="w-16 h-16 text-slate-400 dark:text-slate-600 mb-4" />
                            <h3 className="text-xl font-bold text-slate-700 dark:text-slate-300">Your campaign assets will appear here</h3>
                            <p className="mt-2">Fill in the details on the left and click "Generate Campaign" to get started.</p>
                        </div>
                    )
                 )}
            </div>
        </main>

        <CampaignDetailModal 
            asset={selectedAsset}
            onClose={() => setSelectedAsset(null)}
            onUpscale={handleUpscale}
            onCopy={copyToClipboard}
            onDownloadWithText={handleDownloadWithText}
            onGenerateVideo={handleGenerateVideo}
            isTextRendering={isTextRendering}
        />
        <Modal isOpen={isVideoModalOpen} onClose={closeVideoModal} title={videoModalContent.title}>
            {videoModalContent.body}
        </Modal>
      </>
    );
};

export default CampaignStudio;