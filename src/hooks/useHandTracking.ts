import { useEffect, useRef, useCallback, useState } from 'react';
import type { Hands, Results } from '@mediapipe/hands';

const MEDIAPIPE_HANDS_VERSION = '0.4.1675469240';

export function useHandTracking(videoRef: React.RefObject<HTMLVideoElement | null>, start: boolean = false) {
  const handsRef = useRef<Hands | null>(null);
  const [isCameraDenied, setIsCameraDenied] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);

  // Storage for the latest results that doesn't trigger re-renders
  const latestResults = useRef<Results | null>(null);

  const onResults = useCallback((res: Results) => {
    latestResults.current = res;
  }, []);

  useEffect(() => {
    if (!start) {
      setIsCameraDenied(false);
      latestResults.current = null;
      return;
    }
    if (typeof window === 'undefined') return;

    let isMounted = true;
    let animationFrameId: number | null = null;
    let retryTimerId: ReturnType<typeof setTimeout> | null = null;
    let inFlightSend: Promise<void> | null = null;
    let handsInstance: Hands | null = null;

    setIsCameraDenied(false);

    const videoEl = videoRef.current;

    const scheduleNextFrame = () => {
      if (!isMounted || !handsInstance) return;
      animationFrameId = requestAnimationFrame(processFrame);
    };

    const processFrame = async () => {
      if (!isMounted || !handsInstance) return;

      const currentVideo = videoRef.current;
      if (currentVideo && currentVideo.readyState >= 2) {
        const sendPromise = handsInstance.send({ image: currentVideo });
        inFlightSend = sendPromise;
        try {
          await sendPromise;
        } catch (e) {
          if (isMounted) console.error('Hands process error', e);
        } finally {
          if (inFlightSend === sendPromise) inFlightSend = null;
        }
      }

      scheduleNextFrame();
    };

    const startCamera = (attempt = 0) => {
      // Small delay so any previously released probe stream is fully freed by the browser
      retryTimerId = setTimeout(async () => {
        if (!isMounted) return;

        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480 },
          });

          if (!isMounted) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }

          streamRef.current = stream;
          const activeVideo = videoRef.current;
          if (activeVideo) {
            activeVideo.srcObject = stream;
            activeVideo.onloadedmetadata = () => {
              if (!isMounted) return;
              void activeVideo.play().catch((err) => {
                if (isMounted) console.error('Video play failed:', err);
              });
              scheduleNextFrame();
            };
          } else {
            stream.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
            if (isMounted) setIsCameraDenied(true);
          }
        } catch (err) {
          console.error(`Camera start attempt ${attempt + 1} failed:`, err);
          if (!isMounted) return;
          if (attempt < 2) {
            startCamera(attempt + 1);
          } else {
            setIsCameraDenied(true);
          }
        }
      }, 200 + attempt * 300);
    };

    // Lazy-load MediaPipe Hands only when the user actually enables camera tracking
    const init = async () => {
      try {
        const { Hands: HandsCtor } = await import('@mediapipe/hands');
        if (!isMounted) return;

        const hands = new HandsCtor({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${MEDIAPIPE_HANDS_VERSION}/${file}`,
        });

        hands.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });

        hands.onResults(onResults);
        handsInstance = hands;
        handsRef.current = hands;
        startCamera();
      } catch (err) {
        console.error('Failed to load MediaPipe Hands:', err);
        if (isMounted) setIsCameraDenied(true);
      }
    };

    void init();

    return () => {
      isMounted = false;
      latestResults.current = null;

      if (retryTimerId !== null) {
        clearTimeout(retryTimerId);
        retryTimerId = null;
      }
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
      if (videoEl) {
        videoEl.onloadedmetadata = null;
        videoEl.srcObject = null;
      }
      if (videoRef.current && videoRef.current !== videoEl) {
        videoRef.current.onloadedmetadata = null;
        videoRef.current.srcObject = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      if (handsInstance) {
        const toClose = handsInstance;
        const closeHands = () => {
          void toClose.close();
          if (handsRef.current === toClose) handsRef.current = null;
        };

        if (inFlightSend) {
          void inFlightSend.finally(closeHands);
        } else {
          closeHands();
        }
      }
    };
  }, [videoRef, onResults, start]);

  return { resultsRef: latestResults, isCameraDenied };
}
