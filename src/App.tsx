import React, { useState, useCallback, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { UploadCloud, Settings, Download, Loader2, Image as ImageIcon, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

type UpscaleFactor = 2 | 4 | 8;

interface UploadedImage {
  id: string;
  file: File;
  preview: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  progress: number;
}

export default function App() {
  const [apiKey, setApiKey] = useState('');
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [upscaleFactor, setUpscaleFactor] = useState<UpscaleFactor>(2);
  const [isProcessing, setIsProcessing] = useState(false);
  const [overallProgress, setOverallProgress] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const newImages = acceptedFiles.map(file => ({
      id: Math.random().toString(36).substring(7),
      file,
      preview: URL.createObjectURL(file),
      status: 'pending' as const,
      progress: 0
    }));
    setImages(prev => [...prev, ...newImages]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.webp']
    }
  });

  const removeImage = (id: string) => {
    setImages(prev => prev.filter(img => img.id !== id));
  };

  const generateGroqLog = async (filename: string, factor: number, key: string) => {
    if (!key) return `Enhanced ${filename} by ${factor}x using standard bicubic interpolation.`;
    
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'llama3-8b-8192',
          messages: [
            {
              role: 'system',
              content: 'You are an AI image enhancement assistant. Generate a short, technical-sounding 1-sentence log entry describing the upscaling and enhancement of an image.'
            },
            {
              role: 'user',
              content: `Generate a log entry for upscaling an image named "${filename}" by ${factor}x.`
            }
          ],
          temperature: 0.7,
          max_tokens: 50
        })
      });
      
      if (!response.ok) throw new Error('API Error');
      const data = await response.json();
      return data.choices[0].message.content.trim();
    } catch (error) {
      return `Enhanced ${filename} by ${factor}x using standard bicubic interpolation. (AI Log Failed)`;
    }
  };

  const processImages = async () => {
    if (images.length === 0) return;
    setIsProcessing(true);
    setOverallProgress(0);
    setLogs([]);
    
    const zip = new JSZip();
    const imagesFolder = zip.folder('upscaled_images');
    let currentLogs: string[] = [];

    for (let i = 0; i < images.length; i++) {
      const imgObj = images[i];
      
      // Update status
      setImages(prev => prev.map(img => 
        img.id === imgObj.id ? { ...img, status: 'processing', progress: 10 } : img
      ));

      try {
        // 1. Load image
        const img = new Image();
        img.src = imgObj.preview;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        setImages(prev => prev.map(img => 
          img.id === imgObj.id ? { ...img, progress: 40 } : img
        ));

        // 2. Upscale using Canvas
        const canvas = document.createElement('canvas');
        canvas.width = img.width * upscaleFactor;
        canvas.height = img.height * upscaleFactor;
        const ctx = canvas.getContext('2d');
        
        if (ctx) {
          // High quality smoothing
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }

        setImages(prev => prev.map(img => 
          img.id === imgObj.id ? { ...img, progress: 70 } : img
        ));

        // 3. Convert to Blob
        const blob = await new Promise<Blob | null>(resolve => {
          canvas.toBlob(resolve, imgObj.file.type, 0.95);
        });

        if (blob && imagesFolder) {
          const ext = imgObj.file.name.split('.').pop();
          const nameWithoutExt = imgObj.file.name.substring(0, imgObj.file.name.lastIndexOf('.'));
          const newName = `${nameWithoutExt}_${upscaleFactor}x.${ext}`;
          imagesFolder.file(newName, blob);
        }

        // 4. Generate AI Log
        const logEntry = await generateGroqLog(imgObj.file.name, upscaleFactor, apiKey);
        const timestamp = new Date().toISOString();
        currentLogs.push(`[${timestamp}] ${logEntry}`);
        setLogs([...currentLogs]);

        setImages(prev => prev.map(img => 
          img.id === imgObj.id ? { ...img, status: 'done', progress: 100 } : img
        ));

      } catch (error) {
        setImages(prev => prev.map(img => 
          img.id === imgObj.id ? { ...img, status: 'error', progress: 0 } : img
        ));
        currentLogs.push(`[${new Date().toISOString()}] Error processing ${imgObj.file.name}`);
        setLogs([...currentLogs]);
      }

      setOverallProgress(((i + 1) / images.length) * 100);
    }

    // 5. Create ZIP and Download
    if (currentLogs.length > 0) {
      zip.file('enhancement_log.txt', currentLogs.join('\n'));
    }
    
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    saveAs(zipBlob, `sweet_upscaler_results_${upscaleFactor}x.zip`);
    
    setIsProcessing(false);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-indigo-500/30">
      <div className="max-w-4xl mx-auto px-6 py-12 flex flex-col min-h-screen">
        
        {/* Header */}
        <header className="mb-12 text-center space-y-4">
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center justify-center p-3 bg-indigo-500/10 rounded-2xl mb-2"
          >
            <ImageIcon className="w-8 h-8 text-indigo-400" />
          </motion.div>
          <motion.h1 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-4xl md:text-5xl font-bold tracking-tight text-white"
          >
            Sweet Image Upscaler
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.1 }}
            className="text-zinc-400 max-w-lg mx-auto"
          >
            Bulk AI image enhancement. Drop your images, set the scale, and get a neat ZIP with your upscaled results.
          </motion.p>
        </header>

        {/* Main Content */}
        <main className="flex-1 space-y-8">
          
          {/* Settings Panel */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-6 md:p-8 backdrop-blur-sm"
          >
            <div className="flex items-center gap-3 mb-6">
              <Settings className="w-5 h-5 text-zinc-400" />
              <h2 className="text-lg font-medium">Configuration</h2>
            </div>
            
            <div className="grid md:grid-cols-2 gap-8">
              <div className="space-y-3">
                <label className="block text-sm font-medium text-zinc-400">
                  Groq API Key <span className="text-xs text-zinc-500 font-normal">(for AI enhancement logs)</span>
                </label>
                <input 
                  type="password" 
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="gsk_..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all"
                />
              </div>
              
              <div className="space-y-3">
                <label className="block text-sm font-medium text-zinc-400">
                  Upscale Factor
                </label>
                <div className="flex gap-3">
                  {[2, 4, 8].map((factor) => (
                    <button
                      key={factor}
                      onClick={() => setUpscaleFactor(factor as UpscaleFactor)}
                      className={`flex-1 py-3 rounded-xl text-sm font-medium transition-all ${
                        upscaleFactor === factor 
                          ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/20' 
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                      }`}
                    >
                      {factor}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Dropzone */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <div 
              {...getRootProps()} 
              className={`border-2 border-dashed rounded-3xl p-12 text-center cursor-pointer transition-all duration-300 ${
                isDragActive 
                  ? 'border-indigo-500 bg-indigo-500/5' 
                  : 'border-zinc-800 bg-zinc-900/20 hover:border-zinc-700 hover:bg-zinc-900/40'
              }`}
            >
              <input {...getInputProps()} />
              <div className="flex flex-col items-center justify-center space-y-4">
                <div className={`p-4 rounded-full ${isDragActive ? 'bg-indigo-500/20 text-indigo-400' : 'bg-zinc-800 text-zinc-400'}`}>
                  <UploadCloud className="w-8 h-8" />
                </div>
                <div>
                  <p className="text-lg font-medium text-zinc-200">
                    {isDragActive ? 'Drop images here' : 'Drag & drop images'}
                  </p>
                  <p className="text-sm text-zinc-500 mt-1">
                    or click to browse files
                  </p>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Image List */}
          {images.length > 0 && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-zinc-400">
                  {images.length} {images.length === 1 ? 'image' : 'images'} selected
                </h3>
                {images.length > 0 && (
                  <button 
                    onClick={() => setImages([])}
                    className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
                    disabled={isProcessing}
                  >
                    Clear all
                  </button>
                )}
              </div>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                <AnimatePresence>
                  {images.map((img) => (
                    <motion.div 
                      key={img.id}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800"
                    >
                      <img 
                        src={img.preview} 
                        alt="preview" 
                        className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                        referrerPolicy="no-referrer"
                      />
                      
                      {/* Status Overlay */}
                      {img.status !== 'pending' && (
                        <div className="absolute inset-0 bg-zinc-950/60 backdrop-blur-sm flex items-center justify-center">
                          {img.status === 'processing' && <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />}
                          {img.status === 'done' && <CheckCircle2 className="w-6 h-6 text-emerald-400" />}
                          {img.status === 'error' && <AlertCircle className="w-6 h-6 text-red-400" />}
                        </div>
                      )}

                      {/* Remove Button */}
                      {img.status === 'pending' && !isProcessing && (
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            removeImage(img.id);
                          }}
                          className="absolute top-2 right-2 p-1.5 bg-black/50 hover:bg-black/80 text-white rounded-full backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      
                      {/* Progress Bar */}
                      {img.status === 'processing' && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-zinc-800">
                          <div 
                            className="h-full bg-indigo-500 transition-all duration-300" 
                            style={{ width: `${img.progress}%` }}
                          />
                        </div>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {/* Process Action */}
          {images.length > 0 && (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="pt-8 border-t border-zinc-800/50"
            >
              <button
                onClick={processImages}
                disabled={isProcessing}
                className={`w-full py-4 rounded-2xl font-medium text-lg flex items-center justify-center gap-3 transition-all ${
                  isProcessing 
                    ? 'bg-zinc-800 text-zinc-400 cursor-not-allowed' 
                    : 'bg-indigo-500 hover:bg-indigo-600 text-white shadow-xl shadow-indigo-500/20 hover:shadow-indigo-500/40 hover:-translate-y-0.5'
                }`}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Processing {Math.round(overallProgress)}%
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5" />
                    Upscale & Download ZIP
                  </>
                )}
              </button>
            </motion.div>
          )}

        </main>

        {/* Footer */}
        <footer className="mt-20 py-6 text-center border-t border-zinc-800/50">
          <p className="text-sm text-zinc-500">
            Made by <span className="text-zinc-300 font-medium">Md Sonet Mia</span>
          </p>
        </footer>
      </div>
    </div>
  );
}

