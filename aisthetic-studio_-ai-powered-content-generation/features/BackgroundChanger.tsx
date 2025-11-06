import React, { useState, useMemo, useCallback, useRef } from 'react';
import type { ImageData, SuggestedTheme } from '../types';
import { changeImageBackground, upscaleImage, suggestBackgrounds } from '../services/geminiService';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { ImageUploader } from '../components/ImageUploader';
import { useNotification } from '../contexts/NotificationContext';

// Definisikan komponen Controls di luar untuk mencegah deklarasi ulang pada setiap render
interface ControlsProps {
    onImageUpload: (image: ImageData | null) => void;
    backgroundPrompt: string;
    onPromptChange: (value: string) => void;
    productImage: ImageData | null;
    isSuggestionLoading: boolean;
    onSuggestBackgrounds: () => void;
    suggestedBackgrounds: SuggestedTheme[];
}

const Controls: React.FC<ControlsProps> = ({ 
    onImageUpload, backgroundPrompt, onPromptChange,
    productImage, isSuggestionLoading, onSuggestBackgrounds, suggestedBackgrounds
}) => (
     <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        <div>
            <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">1. Upload Product Photo</h3>
            <ImageUploader id="bg-changer-uploader" iconName="imagePlus" label="Click or drag image" onImageUpload={onImageUpload} />
        </div>
        <div>
            <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">2. Describe New Background</h3>
             <div className="mb-3">
                <button 
                    onClick={onSuggestBackgrounds} 
                    disabled={!productImage || isSuggestionLoading} 
                    className="w-full bg-cyan-50 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300 text-sm font-bold py-2 px-3 rounded-lg flex items-center justify-center hover:bg-cyan-100 dark:hover:bg-cyan-500/30 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed dark:disabled:bg-slate-700 dark:disabled:text-slate-500 transition-all"
                >
                    {isSuggestionLoading ? (
                        <><Loader size="sm" className="mr-2"/> Searching for ideas...</>
                    ) : (
                        <><Icon name="lightbulb" className="w-4 h-4 mr-2"/> Get AI Ideas</>
                    )}
                </button>
                {suggestedBackgrounds.length > 0 && (
                    <div className="pt-3">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Click an idea to use it:</p>
                        <div className="flex flex-wrap gap-2">
                            {suggestedBackgrounds.map((suggestion) => (
                                <button 
                                    key={suggestion.title} 
                                    onClick={() => onPromptChange(suggestion.description)}
                                    className="bg-cyan-50 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300 text-xs font-bold py-1 px-3 rounded-full hover:bg-cyan-100 dark:hover:bg-cyan-500/30 hover:text-cyan-900 transition"
                                    title={suggestion.description}
                                >
                                    {suggestion.title}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
            <textarea 
                id="bg-changer-prompt" 
                value={backgroundPrompt}
                onChange={(e) => onPromptChange(e.target.value)}
                className="w-full p-4 bg-slate-100 dark:bg-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-400 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 focus:outline-none transition" 
                rows={5} 
                placeholder="e.g., 'A beautiful beach at sunset', 'On a marble countertop with soft lighting', 'Floating in a galaxy of stars'"
            />
        </div>
    </div>
);


const BackgroundChanger: React.FC = () => {
    const [productImage, setProductImage] = useState<ImageData | null>(null);
    const [backgroundPrompt, setBackgroundPrompt] = useState('');
    const [resultImage, setResultImage] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isUpscaling, setIsUpscaling] = useState(false);
    const [isSuggestionLoading, setIsSuggestionLoading] = useState(false);
    const [suggestedBackgrounds, setSuggestedBackgrounds] = useState<SuggestedTheme[]>([]);
    const { addToast } = useNotification();
    const resultsRef = useRef<HTMLDivElement>(null);

    const handleImageUpload = useCallback((image: ImageData | null) => {
        setProductImage(image);
        setSuggestedBackgrounds([]);
    }, []);

    const canGenerate = useMemo(() => productImage && backgroundPrompt.trim() && !isLoading, [productImage, backgroundPrompt, isLoading]);

     const handleSuggestBackgrounds = useCallback(async () => {
        if (!productImage || isSuggestionLoading) return;
        setIsSuggestionLoading(true);
        setSuggestedBackgrounds([]);
        try {
            const suggestions = await suggestBackgrounds(productImage);
            setSuggestedBackgrounds(suggestions);
        } catch (error: any) {
            console.error("Error suggesting backgrounds:", error);
            addToast(`Suggestion failed: ${error.message}`, 'error');
        } finally {
            setIsSuggestionLoading(false);
        }
    }, [productImage, addToast, isSuggestionLoading]);

    const handleGenerate = useCallback(async () => {
        if (!productImage || !backgroundPrompt.trim()) return;
        setIsLoading(true);
        setResultImage(null);
        setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
        try {
            const generatedBase64 = await changeImageBackground(productImage, backgroundPrompt);
            setResultImage(`data:image/png;base64,${generatedBase64}`);
        } catch (err: any) {
            console.error("Background change generation failed:", err);
            addToast(`Generation failed: ${err.message}`, 'error');
        } finally {
            setIsLoading(false);
        }
    }, [productImage, backgroundPrompt, addToast]);
    
    const handleUpscale = useCallback(async () => {
        if (!resultImage) return;
        setIsUpscaling(true);
        try {
            const [header, base64Data] = resultImage.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';
            const originalPrompt = `A product with a new background: ${backgroundPrompt}`;
            const upscaledBase64 = await upscaleImage({ base64: base64Data, mimeType }, originalPrompt);
            setResultImage(`data:image/png;base64,${upscaledBase64}`);
            addToast('Image upscaled to HD!', 'success');
        } catch (error: any) {
            console.error("Error upscaling image:", error);
            addToast(`Upscale failed: ${error.message}`, 'error');
        } finally {
            setIsUpscaling(false);
        }
    }, [resultImage, backgroundPrompt, addToast]);

    const ResultDisplay = () => {
        if (!isLoading && !resultImage) {
            return null;
        }

        return (
            <div className="mt-12">
                <h2 className="text-2xl font-bold text-center mb-6 text-slate-800 dark:text-slate-100">
                     {isLoading ? 'AI is creating your new background...' : 'Your New Background'}
                </h2>
                {isLoading && (
                    <div className="text-center p-8">
                        <Loader size="lg" className="mx-auto" />
                        <p className="mt-4 text-slate-500 dark:text-slate-400 font-semibold">Changing background...</p>
                        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">This could take a few moments.</p>
                    </div>
                )}
                {resultImage && (
                    <div className="max-w-md mx-auto bg-white dark:bg-slate-800 rounded-2xl overflow-hidden border border-gray-200 dark:border-slate-700 transition-all shadow-lg hover:shadow-cyan-500/20">
                        <div className="relative">
                            <img src={resultImage} alt={`New background: ${backgroundPrompt}`} className="w-full h-auto object-cover" />
                            {isUpscaling && (
                                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center z-10">
                                    <Loader size="md" />
                                    <p className="text-white text-sm font-semibold mt-2">Upscaling to HD...</p>
                                </div>
                            )}
                        </div>
                        <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-gray-200 dark:border-slate-700 flex justify-center items-center gap-3">
                             <button onClick={handleUpscale} disabled={isUpscaling} className="inline-flex items-center bg-slate-600 text-white text-sm font-semibold py-2 px-4 rounded-xl hover:bg-slate-700 transition-colors shadow-md disabled:opacity-50">
                                {isUpscaling ? <Loader size="sm" className="mr-2" /> : <Icon name="wand" className="w-4 h-4 mr-2" />}
                                {isUpscaling ? 'Upscaling...' : 'Tingkatkan ke HD'}
                            </button>
                            <a href={resultImage} download={`aisthetic_background_${backgroundPrompt.replace(/\s/g, '_')}.png`} className="inline-flex items-center bg-cyan-500 text-white text-sm font-semibold py-2 px-4 rounded-xl hover:bg-cyan-600 transition-colors shadow-md shadow-cyan-500/20">
                                <Icon name="download" className="w-4 h-4 mr-2" />
                                Download Image
                            </a>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    return (
        <div className="bg-white dark:bg-slate-800/50 rounded-3xl shadow-xl p-6 md:p-10 w-full border border-gray-200 dark:border-slate-700 mx-auto max-w-5xl">
            <div className="text-center mb-8">
                 <p className="text-slate-500 dark:text-slate-400">Upload a product photo, describe a new background, and let AI do the magic.</p>
            </div>
            
            <Controls 
                onImageUpload={handleImageUpload}
                backgroundPrompt={backgroundPrompt}
                onPromptChange={setBackgroundPrompt}
                productImage={productImage}
                isSuggestionLoading={isSuggestionLoading}
                onSuggestBackgrounds={handleSuggestBackgrounds}
                suggestedBackgrounds={suggestedBackgrounds}
            />

            <div className="mt-8 text-center">
                <button 
                    onClick={handleGenerate} 
                    disabled={!canGenerate} 
                    className="bg-cyan-500 text-white font-bold py-3 px-8 rounded-xl hover:bg-cyan-600 transition-all disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed disabled:text-slate-500 shadow-lg shadow-cyan-500/30 focus:ring-4 focus:ring-cyan-500/50"
                >
                    <span className="flex items-center justify-center">
                        {isLoading ? <Loader /> : <Icon name="layers" className="w-5 h-5 mr-2" />}
                        {isLoading ? 'Generating...' : 'Change Background'}
                    </span>
                </button>
            </div>
            
            <div ref={resultsRef}>
                <ResultDisplay />
            </div>
        </div>
    );
};

export default BackgroundChanger;