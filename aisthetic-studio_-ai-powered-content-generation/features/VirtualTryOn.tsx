import React, { useState, useMemo, useCallback, useRef } from 'react';
import type { ImageData } from '../types';
import { generateVirtualTryOn, upscaleImage } from '../services/geminiService';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { ImageUploader } from '../components/ImageUploader';
import { useNotification } from '../contexts/NotificationContext';

// Definisikan komponen Controls di luar untuk mencegah deklarasi ulang pada setiap render
interface ControlsProps {
    onProductUpload: (image: ImageData | null) => void;
    onModelUpload: (image: ImageData | null) => void;
}

const Controls: React.FC<ControlsProps> = ({ onProductUpload, onModelUpload }) => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        <div>
            <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">1. Upload Foto Produk</h3>
            <ImageUploader id="vto-product-uploader" iconName="box" label="Unggah Produk" onImageUpload={onProductUpload} />
        </div>
        <div>
            <h3 className="text-xl font-bold mb-3 text-slate-800 dark:text-slate-100">2. Upload Foto Model (Orang)</h3>
            <ImageUploader id="vto-model-uploader" iconName="user" label="Unggah Model" onImageUpload={onModelUpload} />
        </div>
    </div>
);


const VirtualTryOn: React.FC = () => {
    const [productImage, setProductImage] = useState<ImageData | null>(null);
    const [modelImage, setModelImage] = useState<ImageData | null>(null);
    const [resultImage, setResultImage] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isUpscaling, setIsUpscaling] = useState(false);
    const { addToast } = useNotification();
    const resultsRef = useRef<HTMLDivElement>(null);

    const handleProductUpload = useCallback((image: ImageData | null) => {
        setProductImage(image);
    }, []);

    const handleModelUpload = useCallback((image: ImageData | null) => {
        setModelImage(image);
    }, []);

    const canGenerate = useMemo(() => productImage && modelImage && !isLoading, [productImage, modelImage, isLoading]);

    const handleGenerate = useCallback(async () => {
        if (!productImage || !modelImage) return;
        setIsLoading(true);
        setResultImage(null);
        setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
        try {
            const generatedBase64 = await generateVirtualTryOn(productImage, modelImage);
            setResultImage(`data:image/png;base64,${generatedBase64}`);
        } catch (err: any) {
            console.error("Virtual Try-On generation failed:", err);
            addToast(`Generation failed: ${err.message}`, 'error');
        } finally {
            setIsLoading(false);
        }
    }, [productImage, modelImage, addToast]);
    
    const handleUpscale = useCallback(async () => {
        if (!resultImage) return;
        setIsUpscaling(true);
        try {
            const [header, base64Data] = resultImage.split(',');
            const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';
            const originalPrompt = "A model wearing a product in a photorealistic style.";
            const upscaledBase64 = await upscaleImage({ base64: base64Data, mimeType }, originalPrompt);
            setResultImage(`data:image/png;base64,${upscaledBase64}`);
            addToast('Image upscaled to HD!', 'success');
        } catch (error: any) {
            console.error("Error upscaling image:", error);
            addToast(`Upscale failed: ${error.message}`, 'error');
        } finally {
            setIsUpscaling(false);
        }
    }, [resultImage, addToast]);

    const ResultDisplay: React.FC = () => {
        if (!isLoading && !resultImage) {
            return null;
        }

        return (
            <div className="mt-12">
                <h2 className="text-2xl font-bold text-center mb-6 text-slate-800 dark:text-slate-100">
                    {isLoading ? 'AI sedang bekerja, harap tunggu...' : 'Hasil Virtual Try-On Anda'}
                </h2>
                 {isLoading && (
                    <div className="text-center p-8">
                        <Loader size="lg" className="mx-auto" />
                        <p className="mt-4 text-slate-500 dark:text-slate-400 font-semibold">Memakaikan produk ke model...</p>
                        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">Ini mungkin memakan waktu sebentar.</p>
                    </div>
                )}
                {resultImage && (
                    <div className="max-w-md mx-auto bg-white dark:bg-slate-800 rounded-2xl overflow-hidden border border-gray-200 dark:border-slate-700 transition-all shadow-lg hover:shadow-cyan-500/20">
                        <div className="relative">
                            <img src={resultImage} alt="Virtual Try-On Result" className="w-full h-auto object-cover" />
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
                            <a href={resultImage} download="aisthetic_vto_result.png" className="inline-flex items-center bg-cyan-500 text-white text-sm font-semibold py-2 px-4 rounded-xl hover:bg-cyan-600 transition-colors shadow-md shadow-cyan-500/20">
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
                 <p className="text-slate-500 dark:text-slate-400">Unggah foto produk dan foto model, dan AI kami akan memakaikan produk tersebut ke model Anda.</p>
            </div>
            
            <Controls onProductUpload={handleProductUpload} onModelUpload={handleModelUpload} />

            <div className="mt-8 text-center">
                <button 
                    onClick={handleGenerate} 
                    disabled={!canGenerate} 
                    className="bg-cyan-500 text-white font-bold py-3 px-8 rounded-xl hover:bg-cyan-600 transition-all disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed disabled:text-slate-500 shadow-lg shadow-cyan-500/30 focus:ring-4 focus:ring-cyan-500/50"
                >
                    <span className="flex items-center justify-center">
                        {isLoading ? <Loader /> : <Icon name="wand" className="w-5 h-5 mr-2" />}
                        {isLoading ? 'Generating...' : 'Buat Try-On'}
                    </span>
                </button>
            </div>
            
            <div ref={resultsRef}>
                <ResultDisplay />
            </div>
        </div>
    );
};

export default VirtualTryOn;