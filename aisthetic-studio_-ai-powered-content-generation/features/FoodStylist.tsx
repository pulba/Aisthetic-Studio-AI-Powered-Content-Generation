import React, { useState, useMemo, useCallback, useRef } from 'react';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { ResultCard } from '../components/ResultCard';
import { ImageUploader } from '../components/ImageUploader';
import { Accordion } from '../components/Accordion';
import { useNotification } from '../contexts/NotificationContext';
import { generateFoodShots, upscaleImage } from '../services/geminiService';
import type { ImageData, GeneratedImageResult } from '../types';

const FOOD_THEMES = [
    { label: "Gaya Restoran", theme: "in a professional restaurant setting" },
    { label: "Foto Studio", theme: "in a professional photo studio with a clean background" },
    { label: "Sesuai Tema Makanan", theme: "in a setting that matches the food's theme and origin" },
    { label: "Gaya Rumahan", theme: "in a cozy, homestyle kitchen or dining setting" },
    { label: "Piknik / Luar Ruang", theme: "in an outdoor picnic setting with natural light" },
    { label: "Tanpa Tema", theme: "" },
];

const FoodStylist: React.FC = () => {
    const [foodImage, setFoodImage] = useState<ImageData | null>(null);
    const [compositionImage, setCompositionImage] = useState<ImageData | null>(null);
    const [selectedTheme, setSelectedTheme] = useState<string | null>(null);
    
    const [results, setResults] = useState<GeneratedImageResult[]>([]);
    const [isGenerating, setIsGenerating] = useState(false);
    
    const [openSection, setOpenSection] = useState('food-image');
    const resultsRef = useRef<HTMLDivElement>(null);
    const { addToast } = useNotification();

    const handleToggleSection = (id: string) => {
        setOpenSection(prev => (prev === id ? '' : id));
    };

    const isGenerateButtonDisabled = useMemo(() => {
        return !foodImage || (selectedTheme === null && !compositionImage) || isGenerating;
    }, [foodImage, selectedTheme, compositionImage, isGenerating]);
    
    const handleGenerate = useCallback(async () => {
        if (!foodImage || (selectedTheme === null && !compositionImage)) {
            addToast('Please upload a food photo and select a theme or composition reference.', 'error');
            return;
        }

        setIsGenerating(true);
        const stylesAndAngles = [
            'Top-Down Flat Lay', 'Classic 45-Degree Angle', 'Dynamic Action Shot', 
            'Over the Shoulder', 'Cinematic Wide Shot', 'Minimalist Studio'
        ];
        
        const initialResults: GeneratedImageResult[] = stylesAndAngles.map((style, i) => ({
            id: i,
            title: compositionImage ? `Result #${i+1}` : style,
            prompt: '', // Prompt is generated in the service
            isLoading: true,
        }));
        setResults(initialResults);

        if (window.innerWidth < 1024) { 
            setTimeout(() => {
                resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
        }

        try {
            const settledResults = await generateFoodShots(foodImage, compositionImage, selectedTheme);
            
            settledResults.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    setResults(prev => prev.map(r => 
                        r.id === index 
                        ? { ...r, imageUrl: `data:image/png;base64,${result.value}`, isLoading: false } 
                        : r
                    ));
                } else {
                    console.error(`Error generating image for index ${index}:`, result.reason);
                    setResults(prev => prev.map(r => 
                        r.id === index 
                        ? { ...r, error: 'Generation failed.', isLoading: false }
                        : r
                    ));
                }
            });

        } catch (error: any) {
            console.error("Error during generation:", error);
            addToast(error.message || 'An error occurred during generation.', 'error');
            setResults([]); 
        } finally {
            setIsGenerating(false);
        }
    }, [foodImage, compositionImage, selectedTheme, addToast]);
    
    const handleUpscale = useCallback(async (result: GeneratedImageResult) => {
        if (!result.imageUrl) return;
        setResults(prev => prev.map(r => r.id === result.id ? { ...r, isUpscaling: true } : r));
        try {
            const [header, base64Data] = result.imageUrl.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';

            // BUG FIX: Reconstruct a detailed prompt for better upscale context.
            let upscalePrompt: string;
            if (compositionImage) {
                upscalePrompt = `A high-detail, 8k, photorealistic image of food placed into a reference scene with a '${selectedTheme || 'default'}' feel, matching the style of: ${result.title}.`;
            } else {
                upscalePrompt = `A professional, aesthetic, 8k photograph of food. The overall setting is '${selectedTheme || 'general food photography'}'. The specific photographic style is a '${result.title}'.`;
            }

            const upscaledBase64 = await upscaleImage({ base64: base64Data, mimeType }, upscalePrompt);
            setResults(prev => prev.map(r => r.id === result.id ? { ...r, imageUrl: `data:image/png;base64,${upscaledBase64}`, isUpscaling: false } : r));
            addToast('Image upscaled to HD!', 'success');
        } catch (error: any) {
            console.error("Error upscaling image:", error);
            addToast('Failed to upscale image. Please try again.', 'error');
            setResults(prev => prev.map(r => r.id === result.id ? { ...r, isUpscaling: false } : r));
        }
    }, [addToast, compositionImage, selectedTheme]);

    return (
        <main className="flex flex-col lg:flex-row gap-8">
            {/* Left Column: Controls */}
            <div className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-lg border border-slate-200/80 dark:border-slate-800/80 rounded-3xl shadow-2xl shadow-slate-600/10 dark:shadow-black/20 p-6 w-full lg:w-1/3 lg:max-w-md flex-shrink-0 self-start">
                <div className="flex flex-col">
                    <Accordion
                        id="food-image"
                        title="1. Upload Food Photo"
                        isOpen={openSection === 'food-image'}
                        onToggle={handleToggleSection}
                    >
                        <ImageUploader id="food-image-fs" onImageUpload={(img) => {
                            setFoodImage(img);
                            if (img) handleToggleSection('style-theme');
                        }} iconName="coffee" label="Upload Food Photo" />
                    </Accordion>
                     <Accordion
                        id="style-theme"
                        title="2. Style & Theme (Optional)"
                        isOpen={openSection === 'style-theme'}
                        onToggle={handleToggleSection}
                     >
                        <div>
                            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-3">Choose a theme...</p>
                            <div className="grid grid-cols-2 gap-2">
                                {FOOD_THEMES.map(item => (
                                    <button 
                                        key={item.label}
                                        onClick={() => setSelectedTheme(item.theme)}
                                        className={`p-3 text-sm font-bold rounded-lg border-2 transition-all text-center ${selectedTheme === item.theme ? 'border-cyan-500 bg-cyan-50/80 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-200' : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50 hover:border-slate-400 dark:hover:border-slate-500'}`}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                            <div className="my-6 flex items-center text-center">
                                <div className="flex-grow border-t border-slate-300 dark:border-slate-600"></div>
                                <span className="flex-shrink mx-4 text-xs font-semibold text-slate-400 uppercase">OR</span>
                                <div className="flex-grow border-t border-slate-300 dark:border-slate-600"></div>
                            </div>
                             <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-3">...upload a composition reference</p>
                            <ImageUploader id="composition-image-fs" onImageUpload={setCompositionImage} iconName="palette" label="Upload Reference Image" />
                        </div>
                     </Accordion>
                </div>
                 <button onClick={handleGenerate} disabled={isGenerateButtonDisabled} className="w-full bg-cyan-500 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center text-lg hover:bg-cyan-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed focus:ring-4 focus:ring-cyan-500/50 transition-all duration-200 shadow-lg shadow-cyan-500/30 mt-6">
                    {isGenerating ? <><Loader /> <span className="ml-3">Generating...</span></> : <><Icon name="wand" className="w-5 h-5 mr-2" /><span>Generate 6 Images</span></>}
                </button>
            </div>

            {/* Right Column: Results */}
            <div className="flex-grow" ref={resultsRef}>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                    {(results.length > 0 ? results : Array(6).fill(null)).map((r, i) => {
                         if (r) {
                            return (
                                <ResultCard key={r.id} result={r} index={i}>
                                    <button onClick={() => handleUpscale(r)} disabled={r.isUpscaling || r.isLoading} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Upscale to HD">
                                        <Icon name="wand" className="h-5 w-5" />
                                    </button>
                                     <a href={r.imageUrl} download={`aisthetic_food_${r.title.replace(/\s+/g, '_')}.png`} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md" title="Download Image">
                                        <Icon name="download" className="h-5 w-5" />
                                    </a>
                                </ResultCard>
                            )
                        }
                        return (
                           <div key={`placeholder-${i}`} className="bg-white/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl shadow-lg p-4 flex flex-col justify-center items-center aspect-square">
                               <Icon name="image" className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-2" />
                               <p className="text-sm font-semibold text-slate-400 dark:text-slate-500 text-center">Your results will appear here</p>
                           </div>
                        );
                    })}
                </div>
            </div>
        </main>
    );
};

export default FoodStylist;