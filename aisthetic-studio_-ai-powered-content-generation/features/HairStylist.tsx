import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import type { ImageData, GeneratedImageResult } from '../types';
import { generateHairstyles, generateSingleHairstyle, upscaleImage } from '../services/geminiService';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { ImageUploader } from '../components/ImageUploader';
import { useNotification } from '../contexts/NotificationContext';
// Fix: Import the ResultCard component to be used for displaying results.
import { ResultCard } from '../components/ResultCard';

const HAIRSTYLES = {
    wanita: [
        "Butterfly Cut", "Wolf Cut", "Glass Hair Bob", "Italian Bob",
        "Curtain Bangs with Long Hair", "Shag Cut with Wispy Bangs",
        "Bixie Cut (Bob-Pixie)", "Claw Clip Updo", "Sleek High Ponytail", "Box Braids"
    ].sort(),
    pria: [
        "Modern Mullet", "Textured Crop Fade", "Middle Part (E-boy style)",
        "Slick Back Undercut", "Bro Flow", "Curly Hair Fade",
        "Buzz Cut with Line Up", "Man Bun with Undercut", "Quiff with High Fade", "Side Part"
    ].sort(),
};

const HAIR_COLORS = [
  "Natural Black", "Dark Chocolate Brown", "Platinum Blonde", "Cowboy Copper",
  "Cherry Cola Red", "Ashy Brown", "Silver Gray", "Blonde Balayage",
  "Pastel Pink", "Emerald Green", "Deep Ocean Blue"
].sort();

const VIEW_TITLES = ["Tampak Depan", "Sisi Kanan", "Sisi Kiri", "Tampak Belakang"];

const HairStylist: React.FC = () => {
    const [subjectImage, setSubjectImage] = useState<ImageData | null>(null);
    const [gender, setGender] = useState<'pria' | 'wanita'>('wanita');
    const [selectedStyle, setSelectedStyle] = useState<string>(HAIRSTYLES.wanita[0]);
    const [selectedColor, setSelectedColor] = useState<string>(HAIR_COLORS[0]);
    const [results, setResults] = useState<GeneratedImageResult[]>([]);
    const [isGenerating, setIsGenerating] = useState(false);
    const { addToast } = useNotification();
    const resultsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setSelectedStyle(gender === 'wanita' ? HAIRSTYLES.wanita[0] : HAIRSTYLES.pria[0]);
    }, [gender]);

    const canGenerate = useMemo(() => subjectImage && selectedStyle && selectedColor && !isGenerating, [subjectImage, selectedStyle, selectedColor, isGenerating]);

    const handleGenerate = useCallback(async () => {
        if (!canGenerate || !subjectImage) return;

        setIsGenerating(true);
        const initialResults: GeneratedImageResult[] = VIEW_TITLES.map((title, i) => ({
            id: i,
            title,
            prompt: `${selectedColor} ${selectedStyle}`,
            isLoading: true,
        }));
        setResults(initialResults);

        setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);

        try {
            const settledResults = await generateHairstyles(subjectImage, selectedStyle, selectedColor);
            
            settledResults.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    setResults(prev => prev.map(r => 
                        r.id === index 
                        ? { ...r, imageUrl: `data:image/png;base64,${result.value}`, isLoading: false } 
                        : r
                    ));
                } else {
                    setResults(prev => prev.map(r => 
                        r.id === index 
                        ? { ...r, error: (result.reason as Error).message || 'Generation failed.', isLoading: false }
                        : r
                    ));
                }
            });
        } catch (err: any) {
            addToast(err.message || 'An unexpected error occurred.', 'error');
            setResults([]);
        } finally {
            setIsGenerating(false);
        }
    }, [canGenerate, subjectImage, selectedStyle, selectedColor, addToast]);

    const handleRetry = useCallback(async (resultToRetry: GeneratedImageResult) => {
        if (!subjectImage || isGenerating) return;

        const index = resultToRetry.id;
        setResults(prev => prev.map(r => r.id === index ? { ...r, isLoading: true, error: undefined } : r));

        try {
            const base64 = await generateSingleHairstyle(subjectImage, selectedStyle, selectedColor, index);
            setResults(prev => prev.map(r => 
                r.id === index 
                ? { ...r, imageUrl: `data:image/png;base64,${base64}`, isLoading: false } 
                : r
            ));
        } catch (error: any) {
            addToast(error.message || `Failed to retry view #${index + 1}.`, 'error');
            setResults(prev => prev.map(r => 
                r.id === index 
                ? { ...r, error: error.message || 'Generation failed.', isLoading: false } 
                : r
            ));
        }
    }, [subjectImage, selectedStyle, selectedColor, isGenerating, addToast]);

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
            addToast('Failed to upscale image.', 'error');
        } finally {
            setResults(prev => prev.map(r => r.id === result.id ? { ...r, isUpscaling: false } : r));
        }
    }, [addToast]);

    return (
        <div className="w-full max-w-7xl mx-auto">
            {/* Controls Panel */}
            <div className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-lg border border-slate-200/80 dark:border-slate-800/80 rounded-3xl shadow-2xl shadow-slate-600/10 dark:shadow-black/20 p-6 w-full mb-8">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
                    {/* Step 1: Upload */}
                    <div className="flex flex-col h-full">
                        <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">1. Unggah Foto Anda</h3>
                        <div className="flex-grow">
                             <ImageUploader id="hs-subject-uploader" iconName="user" label="Upload Photo" onImageUpload={setSubjectImage} />
                        </div>
                    </div>

                    {/* Step 2: Style */}
                    <div className="space-y-4">
                        <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">2. Pilih Gaya Anda</h3>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Gender</label>
                            <div className="flex gap-2">
                                {(['wanita', 'pria'] as const).map(g => (
                                    <button key={g} onClick={() => setGender(g)} className={`flex-1 p-2 rounded-lg font-semibold text-sm capitalize transition-colors ${gender === g ? 'bg-cyan-500 text-white shadow' : 'bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600'}`}>
                                        {g}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <label htmlFor="hairstyle-select" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Gaya Rambut</label>
                            <select id="hairstyle-select" value={selectedStyle} onChange={e => setSelectedStyle(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500">
                                {HAIRSTYLES[gender].map(style => <option key={style} value={style}>{style}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="haircolor-select" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Warna Rambut</label>
                            <select id="haircolor-select" value={selectedColor} onChange={e => setSelectedColor(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500">
                                {HAIR_COLORS.map(color => <option key={color} value={color}>{color}</option>)}
                            </select>
                        </div>
                    </div>
                    
                    {/* Step 3: Generate */}
                    <div className="flex flex-col h-full justify-between">
                         <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">3. Hasilkan</h3>
                         <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 flex-grow">AI akan menghasilkan 4 sudut pandang gaya rambut baru Anda. Ini mungkin memakan waktu sebentar.</p>
                         <button 
                            onClick={handleGenerate} 
                            disabled={!canGenerate} 
                            className="w-full bg-cyan-500 text-white font-bold py-3 px-8 rounded-xl hover:bg-cyan-600 transition-all disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed disabled:text-slate-500 shadow-lg shadow-cyan-500/30 focus:ring-4 focus:ring-cyan-500/50"
                        >
                            <span className="flex items-center justify-center">
                                {isGenerating ? <Loader /> : <Icon name="wand" className="w-5 h-5 mr-2" />}
                                {isGenerating ? 'Generating...' : 'Create New Look'}
                            </span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Results Grid */}
            <div ref={resultsRef}>
                {(results.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                        {results.map((result) => (
                             <div key={result.id} className="relative">
                                <ResultCard result={result} index={result.id}>
                                    <button onClick={() => handleUpscale(result)} disabled={result.isUpscaling || result.isLoading} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md disabled:opacity-50" title="Upscale to HD">
                                        <Icon name="wand" className="h-5 w-5" />
                                    </button>
                                     <a href={result.imageUrl} download={`aisthetic_hairstyle_${result.id}.png`} className="bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 p-2 rounded-full hover:bg-white dark:hover:bg-slate-700 hover:text-cyan-500 backdrop-blur-sm shadow-md" title="Download Image">
                                        <Icon name="download" className="h-5 w-5" />
                                    </a>
                                </ResultCard>
                                {result.error && !result.isLoading && (
                                    <div className="absolute inset-0 flex items-center justify-center p-4">
                                        <button
                                            onClick={() => handleRetry(result)}
                                            className="bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold py-2 px-4 rounded-xl flex items-center gap-2 hover:bg-slate-200 dark:hover:bg-slate-600 transition shadow-lg border border-slate-200 dark:border-slate-600"
                                            title="Retry Generation"
                                        >
                                            <Icon name="refreshCw" size={16} />
                                            Coba Lagi
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default HairStylist;