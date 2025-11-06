import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Loader } from '../components/Loader';
import { Icon } from '../components/icons';
import { useNotification } from '../contexts/NotificationContext';
import { useBrand } from '../contexts/BrandContext';
import { 
    generateCreativeScript, 
    analyzeAndTagScript, 
    translateScript, 
    generateSpeech 
} from '../services/geminiService';
import { createWavAndMp3Blobs } from '../utils/audioUtils';

const VOICES = {
    "Pria": [
        "Kore", "Charon", "Puck", "Fenrir", "Enceladus", "Umbriel",
        "Algieba", "Algenib", "Rasalgethi", "Iapetus", "Orus", "Achernar",
        "Alnilam", "Schedar", "Gacrux", "Pulcherrima", "Zubenelgenubi",
        "Vindemiatrix", "Sadachbia", "Sadaltager", "Sulafat",
        "Achird", "Despina"
    ].sort(),
    "Wanita": [
        "Zephyr", "Leda", "Aoede", "Callirrhoe", "Autonoe",
        "Erinome", "Laomedeia"
    ].sort()
};

const TONES = [ "Antusias", "Ramah & Menyapa", "Santai (Casual)", "Profesional", "Meyakinkan (Persuasif)", "Mendesak (Urgent)" ];
const SPEED_LABELS = ['Sangat Lambat', 'Lambat', 'Normal', 'Cepat', 'Sangat Cepat'];
const PITCH_LABELS = ['Sangat Rendah', 'Rendah', 'Normal', 'Tinggi', 'Sangat Tinggi'];
const TRANSLATE_LANGS = [
    { value: "English", label: "Inggris" }, { value: "Japanese", label: "Jepang" },
    { value: "Korean", label: "Korea" }, { value: "Mandarin Chinese", label: "Mandarin (China)" },
    { value: "Spanish", label: "Spanyol" }, { value: "French", label: "Perancis" },
    { value: "German", label: "Jerman" }, { value: "Arabic", label: "Arab" },
    { value: "Russian", label: "Rusia" }, { value: "Portuguese", label: "Portugis" },
    { value: "Hindi", label: "Hindi" }, { value: "Italian", label: "Italia" },
    { value: "Turkish", label: "Turki" }, { value: "Dutch", label: "Belanda" },
    { value: "Vietnamese", label: "Vietnam" }, { value: "Thai", label: "Thailand" },
    { value: "Malay", label: "Melayu" }, { value: "Filipino", label: "Filipino" }
];

interface AudioResult {
    wavBlob: Blob;
    mp3Blob: Blob | null;
}

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200/80 dark:border-slate-800/80 p-6 space-y-4">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 pb-3 border-b border-gray-200 dark:border-slate-700">{title}</h2>
        {children}
    </div>
);

const VoiceSelector: React.FC<{
    selectedVoice: string;
    onSelectVoice: (voice: string) => void;
}> = ({ selectedVoice, onSelectVoice }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const { addToast } = useNotification();

    const handlePreview = async (e: React.MouseEvent, voiceName: string) => {
        e.stopPropagation();
        if (previewingVoice) return;

        if (audioRef.current) {
            audioRef.current.pause();
        }

        setPreviewingVoice(voiceName);
        try {
            const base64Audio = await generateSpeech(
                "Halo, ini adalah contoh suara saya.",
                voiceName,
                { stylePrompt: "" }
            );
            const { wavBlob } = createWavAndMp3Blobs(base64Audio);
            const audioUrl = URL.createObjectURL(wavBlob);
            
            audioRef.current = new Audio(audioUrl);
            audioRef.current.play();
            audioRef.current.onended = () => {
                setPreviewingVoice(null);
                URL.revokeObjectURL(audioUrl);
            };
            audioRef.current.onerror = () => {
                 addToast(`Gagal memutar pratinjau untuk ${voiceName}.`, 'error');
                 setPreviewingVoice(null);
                 URL.revokeObjectURL(audioUrl);
            }

        } catch (error) {
            addToast(`Gagal mengambil pratinjau untuk ${voiceName}.`, 'error');
            setPreviewingVoice(null);
        }
    };
    
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="relative" ref={dropdownRef}>
            <label htmlFor="voiceSelectBtn" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Pilihan Suara (Indonesia)</label>
            <button
                id="voiceSelectBtn"
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500 flex justify-between items-center"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
            >
                <span>{selectedVoice}</span>
                <Icon name="chevronDown" className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
                <div
                    className="absolute z-10 mt-1 w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl shadow-lg max-h-60 overflow-y-auto"
                    role="listbox"
                >
                    {Object.entries(VOICES).map(([group, voices]) => (
                        <div key={group}>
                            <h3 className="px-4 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-700/50 sticky top-0">{group}</h3>
                            <ul>
                                {voices.map(voice => (
                                    <li
                                        key={voice}
                                        onClick={() => {
                                            onSelectVoice(voice);
                                            setIsOpen(false);
                                        }}
                                        className={`px-4 py-2 flex justify-between items-center cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 ${selectedVoice === voice ? 'font-bold text-cyan-600 dark:text-cyan-400' : ''}`}
                                        role="option"
                                        aria-selected={selectedVoice === voice}
                                    >
                                        <span>{voice}</span>
                                        <button
                                            onClick={(e) => handlePreview(e, voice)}
                                            disabled={!!previewingVoice}
                                            className="p-1.5 text-slate-500 dark:text-slate-400 rounded-full hover:bg-slate-200 dark:hover:bg-slate-600 disabled:cursor-not-allowed"
                                            title={`Pratinjau suara ${voice}`}
                                        >
                                            {previewingVoice === voice ? <Loader size="sm" /> : <Icon name="play" size={16} />}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}


const AiVoiceStudio: React.FC = () => {
    // States
    const [scriptType, setScriptType] = useState<'jualan' | 'formal'>('jualan');
    const [scriptTone, setScriptTone] = useState(TONES[0]);
    const [scriptInput, setScriptInput] = useState('');
    const [includeTags, setIncludeTags] = useState(true);
    const [mainText, setMainText] = useState('');
    const [selectedVoice, setSelectedVoice] = useState(VOICES.Wanita[0]);
    const [speed, setSpeed] = useState(2);
    const [pitch, setPitch] = useState(2);
    const [translateLang, setTranslateLang] = useState(TRANSLATE_LANGS[0].value);
    const [audioResult, setAudioResult] = useState<AudioResult | null>(null);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);

    // Loading States
    const [isScriptLoading, setIsScriptLoading] = useState(false);
    const [isAnalyzeLoading, setIsAnalyzeLoading] = useState(false);
    const [isTranslateLoading, setIsTranslateLoading] = useState(false);
    const [isVoiceLoading, setIsVoiceLoading] = useState(false);

    const { addToast } = useNotification();
    const { brandIdentity } = useBrand();

    // BUG FIX: Manage audio object URL lifecycle to prevent memory leaks.
    useEffect(() => {
        let currentUrl: string | null = null;
        if (audioResult) {
            currentUrl = URL.createObjectURL(audioResult.wavBlob);
            setAudioUrl(currentUrl);
        }

        // Cleanup function to revoke the object URL when the component unmounts
        // or when a new audioResult is generated.
        return () => {
            if (currentUrl) {
                URL.revokeObjectURL(currentUrl);
            }
        };
    }, [audioResult]);

    // Handlers
    const handleGenerateScript = useCallback(async () => {
        if (!scriptInput.trim()) {
            addToast("Mohon isi deskripsi produk atau topik.", 'error');
            return;
        }
        setIsScriptLoading(true);
        try {
            const script = await generateCreativeScript(
                scriptType === 'jualan' ? 'Jualan Produk' : 'Voice Over Formal',
                scriptTone,
                scriptInput,
                includeTags,
                brandIdentity
            );
            setMainText(script);
            addToast("Script generated successfully!", 'success');
        } catch (error: any) {
            addToast(`Gagal membuat script: ${error.message}`, 'error');
        } finally {
            setIsScriptLoading(false);
        }
    }, [scriptType, scriptTone, scriptInput, includeTags, brandIdentity, addToast]);
    
    const handleAnalyzeText = useCallback(async () => {
        if (!mainText.trim()) {
            addToast("Mohon isi naskah terlebih dahulu.", 'error');
            return;
        }
        setIsAnalyzeLoading(true);
        try {
            const taggedText = await analyzeAndTagScript(mainText);
            setMainText(taggedText);
            addToast("Analysis complete!", 'success');
        } catch (error: any) {
            addToast(`Gagal menganalisis naskah: ${error.message}`, 'error');
        } finally {
            setIsAnalyzeLoading(false);
        }
    }, [mainText, addToast]);

    const handleTranslate = useCallback(async () => {
        if (!mainText.trim()) {
            addToast("Mohon isi naskah terlebih dahulu.", 'error');
            return;
        }
        setIsTranslateLoading(true);
        try {
            const translatedText = await translateScript(mainText, translateLang);
            setMainText(translatedText);
            addToast("Translation successful!", 'success');
        } catch (error: any) {
            addToast(`Gagal menerjemahkan naskah: ${error.message}`, 'error');
        } finally {
            setIsTranslateLoading(false);
        }
    }, [mainText, translateLang, addToast]);

    const handleGenerateVoice = useCallback(async () => {
        if (!mainText.trim()) {
            addToast("Mohon isi naskah terlebih dahulu.", 'error');
            return;
        }
        
        setIsVoiceLoading(true);
        setAudioResult(null);

        try {
            const cleanText = mainText.replace(/\[.*?\]/g, '').replace(/\*\*(.*?)\*\*/g, '$1').trim();
            if (!cleanText) {
                throw new Error('Naskah bersih (tanpa tag) kosong.');
            }

            let stylePrompt = "Ucapkan berikut ini";
            if (SPEED_LABELS[speed] !== 'Normal') stylePrompt += ` dengan kecepatan ${SPEED_LABELS[speed].toLowerCase()}`;
            if (PITCH_LABELS[pitch] !== 'Normal') stylePrompt += ` dan nada ${PITCH_LABELS[pitch].toLowerCase()}`;

            const base64Audio = await generateSpeech(cleanText, selectedVoice, {
                stylePrompt: (stylePrompt === "Ucapkan berikut ini") ? "" : stylePrompt
            });

            const { wavBlob, mp3Blob } = createWavAndMp3Blobs(base64Audio);
            setAudioResult({ wavBlob, mp3Blob });

        } catch (error: any) {
            addToast(`Gagal membuat audio: ${error.message}`, 'error');
        } finally {
            setIsVoiceLoading(false);
        }
    }, [mainText, selectedVoice, speed, pitch, addToast]);

    const downloadBlob = (blob: Blob | null, filename: string) => {
        if (!blob) {
            addToast('File audio tidak tersedia untuk diunduh.', 'error');
            return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();

        // FIX: On mobile browsers, the download may not start if the object URL is revoked immediately.
        // We add a small delay to allow the download to initiate before cleaning up.
        setTimeout(() => {
            URL.revokeObjectURL(url);
            document.body.removeChild(a);
        }, 500);
    };

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <Card title="1. AI Script Generator">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="scriptType" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tipe Script</label>
                        <select id="scriptType" value={scriptType} onChange={e => setScriptType(e.target.value as any)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500">
                            <option value="jualan">Jualan Produk</option>
                            <option value="formal">Voice Over Formal</option>
                        </select>
                    </div>
                    {scriptType === 'jualan' && (
                        <div>
                            <label htmlFor="scriptTone" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tone Bahasa</label>
                            <select id="scriptTone" value={scriptTone} onChange={e => setScriptTone(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500">
                                {TONES.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                        </div>
                    )}
                </div>
                 <div>
                    <label htmlFor="scriptInput" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Deskripsi Produk / Topik</label>
                    <textarea id="scriptInput" value={scriptInput} onChange={e => setScriptInput(e.target.value)} rows={4} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500" placeholder="Contoh: Kopi bubuk Robusta, 100gr, wangi kuat, harga 20rb. Target: anak muda."></textarea>
                </div>
                 <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <input id="includeTags" type="checkbox" checked={includeTags} onChange={e => setIncludeTags(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500" />
                        <label htmlFor="includeTags" className="text-sm text-slate-600 dark:text-slate-300">Sertakan Petunjuk Emosi [tag]</label>
                    </div>
                    <button onClick={handleGenerateScript} disabled={isScriptLoading || !scriptInput.trim()} className="bg-slate-700 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-slate-800 dark:bg-slate-600 dark:hover:bg-slate-500 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-all">
                        {isScriptLoading ? <Loader size="sm" /> : <Icon name="penSquare" size={16} />}
                        <span className="ml-2">{isScriptLoading ? "Generating..." : "Generate Script"}</span>
                    </button>
                </div>
            </Card>

            <Card title="2. Teks untuk Voice-Over">
                <textarea value={mainText} onChange={e => setMainText(e.target.value)} rows={8} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500" placeholder="Tulis naskah Anda di sini atau hasil generate dari atas..."></textarea>
                <button onClick={handleAnalyzeText} disabled={isAnalyzeLoading || !mainText.trim()} className="w-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all border border-slate-300 dark:border-slate-600">
                    {isAnalyzeLoading ? <Loader size="sm" /> : <Icon name="lightbulb" size={16} />}
                    <span className="ml-2">{isAnalyzeLoading ? "Menganalisis..." : "Analisis & Tambah Tag Otomatis"}</span>
                </button>
            </Card>

            <Card title="3. Atur Suara">
                <div className="space-y-4">
                    <VoiceSelector selectedVoice={selectedVoice} onSelectVoice={setSelectedVoice} />
                    <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Kecepatan</label>
                        <div className="flex items-center gap-4">
                            <input type="range" min="0" max="4" value={speed} onChange={e => setSpeed(parseInt(e.target.value))} className="w-full h-2 bg-slate-200 dark:bg-slate-600 rounded-lg appearance-none cursor-pointer accent-cyan-500" />
                            <span className="text-sm text-slate-500 dark:text-slate-400 font-semibold w-28 text-center">{SPEED_LABELS[speed]}</span>
                        </div>
                    </div>
                     <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Nada (Pitch)</label>
                        <div className="flex items-center gap-4">
                            <input type="range" min="0" max="4" value={pitch} onChange={e => setPitch(parseInt(e.target.value))} className="w-full h-2 bg-slate-200 dark:bg-slate-600 rounded-lg appearance-none cursor-pointer accent-cyan-500" />
                            <span className="text-sm text-slate-500 dark:text-slate-400 font-semibold w-28 text-center">{PITCH_LABELS[pitch]}</span>
                        </div>
                    </div>
                </div>
            </Card>

            <Card title="4. Terjemahkan Naskah (Opsi)">
                 <div className="flex gap-4">
                    <select id="translateLang" value={translateLang} onChange={e => setTranslateLang(e.target.value)} className="w-full p-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-cyan-500">
                       {TRANSLATE_LANGS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
                    </select>
                    <button onClick={handleTranslate} disabled={isTranslateLoading || !mainText.trim()} className="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all border border-slate-300 dark:border-slate-600 whitespace-nowrap">
                        {isTranslateLoading ? <Loader size="sm" /> : <Icon name="wand" size={16} />}
                        <span className="ml-2">{isTranslateLoading ? "Menerjemahkan..." : "Terjemahkan"}</span>
                    </button>
                </div>
            </Card>

             <div className="text-center">
                 <button onClick={handleGenerateVoice} disabled={isVoiceLoading || !mainText.trim()} className="w-full bg-cyan-500 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center text-lg hover:bg-cyan-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed focus:ring-4 focus:ring-cyan-500/50 transition-all duration-200 shadow-lg shadow-cyan-500/30">
                    {isVoiceLoading ? <Loader /> : <Icon name="mic" className="w-5 h-5" />}
                    <span className="ml-3">{isVoiceLoading ? "Generating Audio..." : "Generate Suara"}</span>
                </button>

                {audioUrl && (
                    <div className="mt-6 p-6 bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 animate-fade-in">
                        <audio controls src={audioUrl} className="w-full"></audio>
                        <div className="flex gap-4 mt-4 justify-center">
                            <button onClick={() => downloadBlob(audioResult?.mp3Blob || null, 'voice_over.mp3')} disabled={!audioResult?.mp3Blob} className="bg-cyan-600 text-white font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-cyan-700 disabled:bg-cyan-400 disabled:cursor-not-allowed">
                                <Icon name="download" size={16} className="mr-2"/> Download .mp3
                            </button>
                            <button onClick={() => downloadBlob(audioResult?.wavBlob || null, 'voice_over.wav')} className="bg-slate-200 text-slate-800 dark:bg-slate-600 dark:text-slate-100 font-bold py-2 px-4 rounded-xl flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500">
                               <Icon name="download" size={16} className="mr-2"/> Download .wav
                            </button>
                        </div>
                    </div>
                )}
            </div>

        </div>
    );
};

export default AiVoiceStudio;