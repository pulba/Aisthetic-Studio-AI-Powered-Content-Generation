import React, { useState, useMemo, useCallback, useRef } from 'react';
import type { ImageData } from '../types';
import { transferImageStyle, upscaleImage } from '../services/geminiService';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { ImageUploader } from '../components/ImageUploader';
import { useNotification } from '../contexts/NotificationContext';

const StyleTransferStudio: React.FC = () => {
    const [subjectImage, setSubjectImage] = useState<ImageData | null>(null);
    const [referenceImage, setReferenceImage] = useState<ImageData | null>(null);
    const [resultImage, setResultImage] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isUpscaling, setIsUpscaling] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState('');
    const { addToast } = useNotification();
    const resultsRef = useRef<HTMLDivElement>(null);

    const canGenerate = useMemo(() => subjectImage && referenceImage && !isLoading, [subjectImage, referenceImage, isLoading]);

    const handleGenerate = useCallback(async () => {
        if (!subjectImage || !referenceImage) return;
        setIsLoading(true);
        setResultImage(null);
        setLoadingMessage('');
        
        // Auto-scroll on mobile
        setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);

        try {
            const generatedBase64 = await transferImageStyle(subjectImage, referenceImage, setLoadingMessage);
            setResultImage(`data:image/png;base64,${generatedBase64}`);
        } catch (err: any) {
            console.error("Style Transfer generation failed:", err);
            addToast(err.message || 'Failed to create style transfer image. Please try again.', 'error');
        } finally {
            setIsLoading(false);
            setLoadingMessage('');
        }
    }, [subjectImage, referenceImage, addToast]);
    
    const handleUpscale = useCallback(async () => {
        if (!resultImage) return;
        setIsUpscaling(true);
        try {
            const [header, base64Data] = resultImage.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';
            const originalPrompt = "A photorealistic image with a transferred style.";
            const upscaledBase64 = await upscaleImage({ base64: base64Data, mimeType }, originalPrompt);
            setResultImage(`data:image/png;base64,${upscaledBase64}`);
            addToast('Image upscaled to HD!', 'success');
        } catch (error) {
            console.error("Error upscaling image:", error);
            addToast('Failed to upscale image. Please try again.', 'error');
        } finally {
            setIsUpscaling(false);
        }
    }, [resultImage, addToast]);

    return (
        <div className="bg-white dark:bg-slate-800/50 rounded-3xl shadow-xl p-6 md:p-10 w-full border border-gray-200 dark:border-slate-700 mx-auto max-w-5xl">
            <div className="text-center mb-8">
                 <p className="text-slate-500 dark:text-slate-400">Combine a subject from one photo with the style, lighting, and composition of another.</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                <div>
                    <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">1. Upload Subject (Person/Object)</h3>
                    <ImageUploader id="st-subject-uploader" iconName="user" label="Upload Subject" onImageUpload={setSubjectImage} />
                </div>
                <div>
                    <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">2. Upload Style Reference Photo</h3>
                    <ImageUploader id="st-reference-uploader" iconName="palette" label="Upload Reference" onImageUpload={setReferenceImage} />
                </div>
            </div>

            <div className="mt-12 text-center">
                <button 
                    onClick={handleGenerate} 
                    disabled={!canGenerate} 
                    className="bg-cyan-500 text-white font-bold py-3 px-8 rounded-xl hover:bg-cyan-600 transition-all disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed disabled:text-slate-500 shadow-lg shadow-cyan-500/30 focus:ring-4 focus:ring-cyan-500/50"
                >
                    <span className="flex items-center justify-center">
                        {isLoading ? <Loader /> : <Icon name="wand" className="w-5 h-5 mr-2" />}
                        {isLoading ? 'Processing...' : 'Generate Image'}
                    </span>
                </button>
            </div>
            
            <div ref={resultsRef}>
                { (isLoading || resultImage) && (
                    <div className="mt-12">
                         <h2 className="text-2xl font-bold text-center mb-6 text-slate-800 dark:text-slate-100">
                            {isLoading ? 'AI is working, please wait...' : 'Your Style Transfer Result'}
                        </h2>
                        {isLoading && (
                            <div className="text-center p-8">
                                <Loader size="lg" className="mx-auto" />
                                <p className="mt-4 text-slate-500 dark:text-slate-400 font-semibold">{loadingMessage || 'AI is working...'}</p>
                            </div>
                        )}
                        {resultImage && !isLoading && (
                            <div className="max-w-md mx-auto bg-white dark:bg-slate-800 rounded-2xl overflow-hidden border border-gray-200 dark:border-slate-700 transition-all shadow-lg hover:shadow-cyan-500/20">
                                <div className="relative">
                                    <img src={resultImage} alt="Style Transfer Result" className="w-full h-auto object-cover" />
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
                                    <a href={resultImage} download="aisthetic_style_transfer.png" className="inline-flex items-center bg-cyan-500 text-white text-sm font-semibold py-2 px-4 rounded-xl hover:bg-cyan-600 transition-colors shadow-md shadow-cyan-500/20">
                                        <Icon name="download" className="w-4 h-4 mr-2" />
                                        Download Image
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default StyleTransferStudio;