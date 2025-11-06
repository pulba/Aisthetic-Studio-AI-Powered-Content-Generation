import React, { useState, useMemo, useCallback, useRef } from 'react';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { ResultCard } from '../components/ResultCard';
import { ImageUploader } from '../components/ImageUploader';
import { useNotification } from '../contexts/NotificationContext';
import { generateHeadshots, upscaleImage, generateSingleHeadshot } from '../services/geminiService';
import type { ImageData, GeneratedImageResult } from '../types';

const INSPIRATIONS = [
    { label: "LinkedIn Pro", prompt: "A professional headshot for a LinkedIn profile. The person is wearing a dark navy suit with a white shirt. The background is a softly blurred modern office environment. The lighting is soft and flattering, creating a confident and approachable look." },
    { label: "Casual Outdoor", prompt: "A casual, friendly portrait taken outdoors. The person is wearing a comfortable sweater. The background is a park with lush greenery, softly blurred (bokeh effect). The lighting is warm and natural, like the golden hour just before sunset." },
    { label: "Creative Black & White", prompt: "A dramatic, artistic black and white portrait. The lighting is high-contrast, coming from the side (Rembrandt lighting) to create a thoughtful and intense mood. The background is a simple dark grey studio backdrop." },
    { label: "Modern Cafe", prompt: "A warm and approachable photo taken in a cozy, modern cafe. The person is wearing a casual shirt and smiling gently. The background shows soft, out-of-focus cafe lights and plants." },
];

const HeadshotStudio: React.FC = () => {
    const [referenceImage, setReferenceImage] = useState<ImageData | null>(null);
    const [stylePrompt, setStylePrompt] = useState('');
    const [results, setResults] = useState<GeneratedImageResult[]>([]);
    const [isGenerating, setIsGenerating] = useState(false);
    
    const resultsRef = useRef<HTMLDivElement>(null);
    const { addToast } = useNotification();

    const isGenerateButtonDisabled = useMemo(() => {
        return !referenceImage || !stylePrompt.trim() || isGenerating;
    }, [referenceImage, stylePrompt, isGenerating]);

    const handleGenerate = useCallback(async () => {
        if (!referenceImage || !stylePrompt.trim()) return;

        setIsGenerating(true);
        
        const initialResults: GeneratedImageResult[] = Array(4).fill(0).map((_, i) => ({
            id: i,
            title: `Headshot Variation #${i + 1}`,
            prompt: stylePrompt,
            isLoading: true,
        }));
        setResults(initialResults);

        if (window.innerWidth < 1024) { 
            setTimeout(() => {
                resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
        }

        try {
            const settledResults = await generateHeadshots(referenceImage, stylePrompt);
            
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
                        ? { ...r, error: (result.reason as Error).message || 'Generation failed.', isLoading: false }
                        : r
                    ));
                }
            });

            const failures = settledResults.filter(r => r.status === 'rejected').length;
            if (failures > 0) {
                 addToast(`${failures} image(s) could not be generated. You can retry them individually.`, 'error');
            }

        } catch (error: any) {
            console.error("Error during generation:", error);
            addToast(error.message || 'An error occurred during generation.', 'error');
            setResults([]); 
        } finally {
            setIsGenerating(false);
        }
    }, [stylePrompt, referenceImage, addToast]);

    const handleRetry = useCallback(async (resultToRetry: GeneratedImageResult) => {
        if (!referenceImage || !stylePrompt.trim()) return;

        const index = resultToRetry.id;
        
        setResults(prev => prev.map(r => 
            r.id === index 
            ? { ...r, isLoading: true, error: undefined } 
            : r
        ));

        try {
            const base64 = await generateSingleHeadshot(referenceImage, stylePrompt, index);
            setResults(prev => prev.map(r => 
                r.id === index 
                ? { ...r, imageUrl: `data:image/png;base64,${base64}`, isLoading: false } 
                : r
            ));
            addToast(`Variation #${index + 1} regenerated successfully!`, 'success');
        } catch (error: any) {
            console.error(`Error retrying generation for index ${index}:`, error);
            addToast(error.message || `Failed to regenerate variation #${index + 1}.`, 'error');
            setResults(prev => prev.map(r => 
                r.id === index 
                ? { ...r, error: error.message || 'Generation failed.', isLoading: false } 
                : r
            ));
        }
    }, [referenceImage, stylePrompt, addToast]);
    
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
            console.error("Error upscaling image:", error);
            addToast(`Upscale failed: ${error.message}`, 'error');
            setResults(prev => prev.map(r => r.id === result.id ? { ...r, isUpscaling: false } : r));
        }
    }, [addToast]);

    return (
        <main className="flex flex-col lg:flex-row gap-8 lg:gap-12">
            {/* Left Column: Controls */}
            <div className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-lg border border-slate-200/80 dark:border-slate-800/80 rounded-3xl shadow-2xl shadow-slate-600/10 dark:shadow-black/20 p-6 w-full lg:w-1/3 lg:max-w-md flex-shrink-0 self-start space-y-6">
                <div>
                    <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">1. Upload Your Photo</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Gunakan foto wajah yang jelas, menghadap ke depan, dengan pencahayaan yang baik untuk hasil terbaik.</p>
                    <div className="mt-4">
                        <ImageUploader id="headshot-ref-uploader" onImageUpload={setReferenceImage} iconName="user" label="Upload Reference Photo" />
                    </div>
                </div>

                <div>
                    <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">2. Describe Your Style</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Jelaskan pakaian, latar belakang, pencahayaan, dan suasana yang Anda inginkan.</p>
                    <textarea 
                        value={stylePrompt} 
                        onChange={(e) => setStylePrompt(e.target.value)} 
                        rows={6} 
                        className="mt-4 w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 transition dark:placeholder-slate-400" 
                        placeholder="Contoh: Seorang profesional mengenakan jas biru tua dengan latar belakang kantor modern yang blur, pencahayaan lembut dari samping, tersenyum tipis..."
                    />
                    <div className="mt-2">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Butuh inspirasi? Klik salah satu:</p>
                        <div className="flex flex-wrap gap-2">
                            {INSPIRATIONS.map((item) => (
                                <button 
                                    key={item.label} 
                                    onClick={() => setStylePrompt(item.prompt)}
                                    className="bg-cyan-50 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300 text-xs font-bold py-1 px-3 rounded-full hover:bg-cyan-100 dark:hover:bg-cyan-500/30 hover:text-cyan-900 transition"
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
                 <button onClick={handleGenerate} disabled={isGenerateButtonDisabled} className="w-full bg-cyan-500 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center text-lg hover:bg-cyan-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed focus:ring-4 focus:ring-cyan-500/50 transition-all duration-200 shadow-lg shadow-cyan-500/30">
                    {isGenerating ? <><Loader /> <span className="ml-3">Generating...</span></> : <><Icon name="wand" className="w-5 h-5 mr-2" /><span>Generate Headshots</span></>}
                </button>
            </div>

            {/* Right Column: Results */}
            <div className="flex-grow" ref={resultsRef}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {(results.length > 0 ? results : Array(4).fill(null)).map((r, i) => {
                        if (r) {
                            return (
                                <div key={r.id} className="relative">
                                    <ResultCard result={r} index={i}>
                                        <button onClick={() => handleUpscale(r)} disabled={r.isUpscaling || r.isLoading} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Upscale to HD">
                                            <Icon name="wand" className="h-5 w-5" />
                                        </button>
                                         <a href={r.imageUrl} download={`aisthetic_headshot_${i + 1}.png`} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md" title="Download Image">
                                            <Icon name="download" className="h-5 w-5" />
                                        </a>
                                    </ResultCard>
                                    {r.error && !r.isLoading && (
                                        <div className="absolute inset-0 flex items-center justify-center p-4">
                                            <button
                                                onClick={() => handleRetry(r)}
                                                className="bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold py-2 px-4 rounded-xl flex items-center gap-2 hover:bg-slate-200 dark:hover:bg-slate-600 transition shadow-lg border border-slate-200 dark:border-slate-600"
                                                title="Retry Generation"
                                            >
                                                <Icon name="refreshCw" size={16} />
                                                Retry
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )
                        }
                        // Placeholder
                        return (
                           <div key={`placeholder-${i}`} className="bg-white/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl shadow-lg p-4 flex flex-col justify-center items-center aspect-square">
                               <Icon name="camera" className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-2" />
                               <p className="text-sm font-semibold text-slate-400 dark:text-slate-500 text-center">Your results will appear here</p>
                           </div>
                        );
                    })}
                </div>
            </div>
        </main>
    );
};

export default HeadshotStudio;