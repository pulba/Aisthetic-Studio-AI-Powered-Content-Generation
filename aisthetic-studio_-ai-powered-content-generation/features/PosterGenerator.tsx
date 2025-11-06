import React, { useState, useMemo, useCallback, useRef } from 'react';
import { ImageUploader } from '../components/ImageUploader';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import type { IconName } from '../components/icons';
import { ResultCard } from '../components/ResultCard';
import { useNotification } from '../contexts/NotificationContext';
import { useBrand } from '../contexts/BrandContext';
import {
    generatePoster,
    upscaleImage,
    generatePosterCaption,
    suggestVisualElements,
} from '../services/geminiService';
import type { ImageData, GeneratedImageResult } from '../types';
import { Modal } from '../components/Modal';

type SelectableOption = {
    id: string;
    label: string;
    icon: IconName;
    promptValue: string;
};

const TYPOGRAPHY_STYLES: SelectableOption[] = [
    { id: '3d-gradient', label: '3D Gradient', icon: 'type', promptValue: '3D bold gradient headline' },
    { id: 'neon', label: 'Neon Glow', icon: 'type', promptValue: 'neon glow text effect' },
    { id: 'handwritten', label: 'Handwritten', icon: 'type', promptValue: 'elegant handwritten script' },
    { id: 'minimalist', label: 'Minimalist', icon: 'type', promptValue: 'bold minimalist sans-serif' },
    { id: 'vintage', label: 'Vintage', icon: 'type', promptValue: 'vintage textured text' },
    { id: 'metallic', label: 'Metallic', icon: 'type', promptValue: 'metallic foil stamp text' },
];

const LENS_EFFECTS: SelectableOption[] = [
    { id: 'bokeh', label: 'Bokeh', icon: 'sparkles', promptValue: 'soft bokeh background' },
    { id: 'fisheye', label: 'Fisheye', icon: 'sparkles', promptValue: 'playful fish eye lens effect' },
    { id: 'cinematic', label: 'Cinematic', icon: 'sparkles', promptValue: 'cinematic lens with wide angle and soft vignette' },
    { id: 'macro', label: 'Macro', icon: 'sparkles', promptValue: 'extreme close-up macro lens shot focusing on texture' },
    { id: 'soft-focus', label: 'Soft Focus', icon: 'sparkles', promptValue: 'dreamy soft focus effect' },
    { id: 'none', label: 'None', icon: 'sparkles', promptValue: '' },
];


const OptionButton: React.FC<{ option: SelectableOption, isSelected: boolean, onClick: (id: string) => void }> = ({ option, isSelected, onClick }) => (
    <button
        type="button"
        onClick={() => onClick(option.id)}
        className={`p-2 text-center rounded-lg border-2 transition-all text-xs font-bold flex flex-col items-center justify-center gap-1 ${isSelected ? 'border-cyan-500 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200' : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50 hover:border-slate-400 dark:hover:border-slate-500'}`}
    >
        <Icon name={option.icon} size={20} />
        <span>{option.label}</span>
    </button>
);

const PosterGenerator: React.FC = () => {
    // Basic Info
    const [productImage, setProductImage] = useState<ImageData | null>(null);
    const [productName, setProductName] = useState('');
    const [slogan, setSlogan] = useState('');
    const [cta, setCta] = useState('');

    // Art Direction Inputs
    const [background, setBackground] = useState('');
    const [foreground, setForeground] = useState('');
    const [typographyStyle, setTypographyStyle] = useState(TYPOGRAPHY_STYLES[0].id);
    const [lensEffect, setLensEffect] = useState(LENS_EFFECTS[0].id);
    const [modelDetails, setModelDetails] = useState({ age: '', ethnicity: '', expression: '' });
    const [isModelSectionOpen, setIsModelSectionOpen] = useState(false);

    // State Management
    const [isGenerating, setIsGenerating] = useState(false);
    const [isFgVisualsLoading, setIsFgVisualsLoading] = useState(false);
    const [isBgVisualsLoading, setIsBgVisualsLoading] = useState(false);
    const [results, setResults] = useState<GeneratedImageResult[]>([]);
    const [status, setStatus] = useState('Generate 6 Posters');
    const resultsRef = useRef<HTMLDivElement>(null);
    const { addToast } = useNotification();
    const { brandIdentity } = useBrand();

    // Modal State
    const [isCaptionModalOpen, setIsCaptionModalOpen] = useState(false);
    const [captionModalContent, setCaptionModalContent] = useState({ title: '', body: <></> });

    const canGenerate = useMemo(() => {
        return productImage && productName.trim() && slogan.trim() && !isGenerating;
    }, [productImage, productName, slogan, isGenerating]);

    const handleSuggestVisuals = async (elementType: 'foreground' | 'background') => {
        if (!productImage) return;
    
        const isLoading = elementType === 'foreground' ? isFgVisualsLoading : isBgVisualsLoading;
        if (isLoading) return;
    
        const setLoading = elementType === 'foreground' ? setIsFgVisualsLoading : setIsBgVisualsLoading;
        setLoading(true);
    
        try {
            const suggestions = await suggestVisualElements(productImage, elementType);
            if (elementType === 'foreground') {
                setForeground(suggestions);
            } else {
                setBackground(suggestions);
            }
        } catch (error: any) {
            addToast(`Gagal memberi ide: ${error.message}`, 'error');
        } finally {
            setLoading(false);
        }
    };
    
    const handleGenerate = useCallback(async () => {
        if (!canGenerate || !productImage) return;
    
        setIsGenerating(true);
        setStatus('Generating creative concepts...');
        setResults([]);
        
        if (window.innerWidth < 1024) { 
            setTimeout(() => {
                resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
        }
    
        try {
            const fullPromptDetails = {
                productName,
                slogan,
                cta,
                shootAngle: '', // This is now handled by variation instructions
                background,
                foreground,
                typographyStyle: TYPOGRAPHY_STYLES.find(t => t.id === typographyStyle)?.promptValue || '',
                lensEffect: LENS_EFFECTS.find(l => l.id === lensEffect)?.promptValue || '',
                model: (modelDetails.age || modelDetails.ethnicity || modelDetails.expression) ? 
                       `A model with the following description: Age: ${modelDetails.age}, Ethnicity: ${modelDetails.ethnicity}, Expression/Pose: ${modelDetails.expression}` : '',
            };

            const variationInstructions = [
                "Use a dynamic 45-degree angle shot. Focus on a clean, minimalist composition.",
                "Use a top-down flat lay shot. Create a very dynamic and energetic scene with strong motion blur.",
                "Use a dramatic low-angle shot. Employ cinematic lighting with high contrast and deep shadows.",
                "Use a straight-on eye-level shot. Emphasize background elements for a rich, atmospheric environment.",
                "Use a high aerial shoot angle. Take a more artistic and abstract approach to the composition.",
                "Use a bird's eye view (90 degrees). Create a classic, well-balanced commercial shot that is bright and appealing."
            ];

            const initialResults: GeneratedImageResult[] = variationInstructions.map((variation, index) => ({
                id: index,
                title: `Poster Concept #${index + 1}`,
                prompt: variation, // The prompt is now the variation instruction itself
                isLoading: true,
            }));
            setResults(initialResults);

            let completedCount = 0;
            setStatus(`Generating 1 of 6...`);
    
            const generationPromises = variationInstructions.map((variation, index) =>
                generatePoster(
                    productImage,
                    fullPromptDetails,
                    brandIdentity,
                    variation
                )
                .then(finalImageBase64 => {
                    completedCount++;
                    setStatus(`Generating ${completedCount + 1} of 6...`);
                    setResults(prev => prev.map(r => r.id === index ? { ...r, imageUrl: `data:image/png;base64,${finalImageBase64}`, isLoading: false } : r));
                })
                .catch(err => {
                    completedCount++;
                    setStatus(`Generating ${completedCount + 1} of 6...`);
                    console.error(`Error generating poster for variation: ${variation}`, err);
                    setResults(prev => prev.map(r => r.id === index ? { ...r, error: err.message || 'Failed to generate.', isLoading: false } : r));
                })
            );
            
            await Promise.allSettled(generationPromises);
    
        } catch (error: any) {
            console.error("Error during poster generation:", error);
            addToast(`Generation failed: ${error.message}`, 'error');
            setResults([]);
        } finally {
            setIsGenerating(false);
            setStatus('Generate 6 Posters');
        }
    }, [
        canGenerate, productImage, productName, slogan, cta, background, foreground, 
        typographyStyle, lensEffect, modelDetails, brandIdentity, addToast
    ]);
    
    const handleUpscale = useCallback(async (result: GeneratedImageResult) => {
        if (!result.imageUrl) return;
        setResults(prev => prev.map(r => r.id === result.id ? { ...r, isUpscaling: true } : r));
        try {
            const [header, base64Data] = result.imageUrl.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';
            const upscaledBase64 = await upscaleImage({ base64: base64Data, mimeType }, result.prompt);
            setResults(prev => prev.map(r => r.id === result.id ? { ...r, imageUrl: `data:image/png;base64,${upscaledBase64}`, isUpscaling: false } : r));
            addToast('Image upscaled to HD!', 'success');
        } catch (error: any) {
            addToast(`Upscale failed: ${error.message}`, 'error');
            setResults(prev => prev.map(r => r.id === result.id ? { ...r, isUpscaling: false } : r));
        }
    }, [addToast]);
    
    const copyToClipboard = useCallback((text: string) => {
        navigator.clipboard.writeText(text).then(() => addToast('Copied to clipboard!', 'success'));
    }, [addToast]);

    const handleGenerateCaptionClick = useCallback(async (result: GeneratedImageResult, currentProductName: string, currentSlogan: string) => {
        if (!result.imageUrl) return;
        setCaptionModalContent({
            title: '✨ Generating AI Caption',
            body: <div className="text-center p-4"><Loader size="lg"/></div>
        });
        setIsCaptionModalOpen(true);
        try {
            const caption = await generatePosterCaption(result.imageUrl, currentProductName, currentSlogan);
            setCaptionModalContent({
                title: '✨ Your AI-Generated Caption',
                body: (
                    <div>
                        <div className="whitespace-pre-wrap bg-slate-100 dark:bg-slate-700 p-4 rounded-xl mb-4 max-h-60 overflow-y-auto">{caption}</div>
                        <button onClick={() => copyToClipboard(caption)} className="w-full bg-cyan-500 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-cyan-600">
                            <Icon name="copy" className="w-4 h-4 mr-2"/>Copy Caption
                        </button>
                    </div>
                )
            });
        } catch (error: any) {
            addToast(`Failed to generate caption: ${error.message}`, 'error');
            setIsCaptionModalOpen(false);
        }
    }, [addToast, copyToClipboard]);
    
    return (
      <>
        <main className="flex flex-col lg:flex-row gap-8">
            <div className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-lg border border-slate-200/80 dark:border-slate-800/80 rounded-3xl shadow-2xl shadow-slate-600/10 dark:shadow-black/20 p-6 w-full lg:w-1/3 lg:max-w-md flex-shrink-0 self-start space-y-4">
                {/* Step 1: Image & Basic Text */}
                <div className="space-y-4 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl">
                    <h3 className="text-lg font-bold">1. Aset Utama</h3>
                    <ImageUploader id="poster-product-image" onImageUpload={setProductImage} iconName="imagePlus" label="Upload Product Image" />
                    <input value={productName} onChange={(e) => setProductName(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl" placeholder="Nama Produk (e.g., Kopi Susu Mantap)"/>
                    <input value={slogan} onChange={(e) => setSlogan(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl" placeholder="Slogan / Tagline (e.g., Segarnya Bikin Semangat!)"/>
                    <input value={cta} onChange={(e) => setCta(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl" placeholder="Info Kontak / CTA (e.g., Pesan: 0812-3456)"/>
                </div>

                {/* Step 2: Art Direction */}
                <div className="space-y-4 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl">
                    <h3 className="text-lg font-bold">2. Arahan Gaya (Art Direction)</h3>
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Background & Foreground</label>
                        <textarea value={background} onChange={e => setBackground(e.target.value)} rows={2} className="w-full p-2 bg-slate-100 dark:bg-slate-700 rounded-lg" placeholder="Background (e.g., meja kayu rustic)"/>
                        <button onClick={() => handleSuggestVisuals('background')} disabled={!productImage || isBgVisualsLoading} className="text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:underline mt-1 disabled:opacity-50 w-full text-left">
                            {isBgVisualsLoading ? 'Mencari ide...' : '✨ Beri Ide Otomatis untuk Background'}
                        </button>
                        <textarea value={foreground} onChange={e => setForeground(e.target.value)} rows={2} className="w-full p-2 bg-slate-100 dark:bg-slate-700 rounded-lg mt-2" placeholder="Foreground (e.g., uap panas dengan motion blur)"/>
                         <button onClick={() => handleSuggestVisuals('foreground')} disabled={!productImage || isFgVisualsLoading} className="text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:underline mt-1 disabled:opacity-50 w-full text-left">
                            {isFgVisualsLoading ? 'Mencari ide...' : '✨ Beri Ide Otomatis untuk Foreground'}
                         </button>
                    </div>
                     <div>
                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Typography Style</label>
                        <div className="grid grid-cols-3 gap-2">
                             {TYPOGRAPHY_STYLES.map(opt => <OptionButton key={opt.id} option={opt} isSelected={typographyStyle === opt.id} onClick={setTypographyStyle} />)}
                        </div>
                    </div>
                     <div>
                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Lens & Effects</label>
                        <div className="grid grid-cols-3 gap-2">
                            {LENS_EFFECTS.map(opt => <OptionButton key={opt.id} option={opt} isSelected={lensEffect === opt.id} onClick={setLensEffect} />)}
                        </div>
                    </div>
                    <div>
                        <button onClick={() => setIsModelSectionOpen(p => !p)} className="w-full text-left font-semibold text-slate-700 dark:text-slate-300 flex justify-between items-center">
                            Model (Opsional)
                            <Icon name="chevronDown" className={`transition-transform ${isModelSectionOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {isModelSectionOpen && (
                            <div className="mt-2 space-y-2 animate-fade-in">
                                <input value={modelDetails.age} onChange={e => setModelDetails(p => ({...p, age: e.target.value}))} className="w-full p-2 bg-slate-100 dark:bg-slate-700 rounded-lg" placeholder="Usia (e.g., anak-anak, dewasa muda 25 thn)"/>
                                <input value={modelDetails.ethnicity} onChange={e => setModelDetails(p => ({...p, ethnicity: e.target.value}))} className="w-full p-2 bg-slate-100 dark:bg-slate-700 rounded-lg" placeholder="Etnis (e.g., Indonesia, Korea)"/>
                                <input value={modelDetails.expression} onChange={e => setModelDetails(p => ({...p, expression: e.target.value}))} className="w-full p-2 bg-slate-100 dark:bg-slate-700 rounded-lg" placeholder="Ekspresi & Pose (e.g., senyum lebar, pose dinamis)"/>
                            </div>
                        )}
                    </div>
                </div>

                <button onClick={handleGenerate} disabled={!canGenerate} className="w-full bg-cyan-500 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center text-lg hover:bg-cyan-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed focus:ring-4 focus:ring-cyan-500/50 transition-all duration-200 shadow-lg shadow-cyan-500/30 mt-4">
                     {isGenerating ? <><Loader /> <span className="ml-3">{status}</span></> : <><Icon name="zap" className="w-5 h-5 mr-2" /><span>{status}</span></>}
                </button>
            </div>

            <div className="flex-grow" ref={resultsRef}>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                     {results.length > 0 ? (
                        results.map((r, i) => (
                            <ResultCard key={r.id} result={r} index={i}>
                                <button onClick={() => handleUpscale(r)} disabled={r.isUpscaling || r.isLoading} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Upscale to HD">
                                    <Icon name="wand" className="h-5 w-5" />
                                </button>
                                <button onClick={() => handleGenerateCaptionClick(r, productName, slogan)} disabled={r.isLoading || !r.imageUrl} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Generate Caption">
                                    <Icon name="penSquare" className="h-5 w-5" />
                                </button>
                                <a href={r.imageUrl} download={`aisthetic_poster_${r.title.replace(/\s+/g, '_')}.png`} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md" title="Download Image">
                                    <Icon name="download" className="h-5 w-5" />
                                </a>
                            </ResultCard>
                        ))
                    ) : (
                        Array.from({ length: 6 }).map((_, i) => (
                           <div key={i} className="bg-white/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl shadow-lg p-4 flex flex-col justify-center items-center aspect-square animate-pulse">
                               <Icon name="layoutTemplate" className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-2" />
                               <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-3/4"></div>
                               <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/2 mt-2"></div>
                           </div>
                        ))
                    )}
                </div>
            </div>
        </main>
        <Modal isOpen={isCaptionModalOpen} onClose={() => setIsCaptionModalOpen(false)} title={captionModalContent.title}>
            {captionModalContent.body}
        </Modal>
      </>
    );
};

export default PosterGenerator;