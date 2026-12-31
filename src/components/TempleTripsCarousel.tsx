import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  MapPin,
  X,
  ZoomIn,
} from "lucide-react";
import type { TempleTrip } from "@/types/database";
import { formatDateDMY } from "@/utils/dates";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";

interface Props {
  trips: TempleTrip[];
}

function getFallbackTempleImage(trip: TempleTrip): string {
  const searchable = `${trip.title ?? ""} ${trip.description ?? ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  let fileName = "asuncion.webp";
  if (searchable.includes("porto alegre")) {
    fileName = "porto-alegre.webp";
  } else if (searchable.includes("cordoba")) {
    fileName = "cordoba.webp";
  }

  const base = import.meta.env.BASE_URL || "/";
  return `${base.endsWith("/") ? base : `${base}/`}temples/${fileName}`;
}

function FlyerImage({
  src,
  alt,
  className,
  zoomLabel,
  onClick,
  onError,
}: {
  src: string;
  alt: string;
  className?: string;
  zoomLabel: string;
  onClick?: () => void;
  onError: () => void;
}) {
  const image = (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={onError}
      className={className}
    />
  );

  if (!onClick) return image;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-forest"
      aria-label={zoomLabel}
    >
      {image}
      <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition group-hover:bg-slate-900">
        <ZoomIn className="h-3.5 w-3.5" />
        Ampliar
      </span>
    </button>
  );
}

function TripMedia({
  trip,
  onOpenLightbox,
}: {
  trip: TempleTrip;
  onOpenLightbox: (trip: TempleTrip) => void;
}) {
  const realFlyerUrl = trip.flyer_url?.trim() || null;
  const isFallback = !realFlyerUrl;
  const mediaUrl = realFlyerUrl ?? getFallbackTempleImage(trip);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [mediaUrl]);

  const failed = failedSrc === mediaUrl;

  if (failed) {
    if (isFallback) return null;
    return (
      <div className="flex h-40 w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-50 to-teal-50 p-4 text-center text-emerald-800">
        <MapPin className="h-7 w-7 text-emerald-600" />
        <span className="text-xs font-medium">Flyer no disponible</span>
      </div>
    );
  }

  return (
    <div className="relative h-56 w-full overflow-hidden bg-slate-100 sm:h-64 md:h-72">
      <FlyerImage
        src={mediaUrl}
        alt={
          isFallback
            ? `${trip.title} - imagen ilustrativa`
            : trip.title
        }
        zoomLabel={
          isFallback
            ? `Ampliar imagen ilustrativa de ${trip.title}`
            : `Ampliar flyer de ${trip.title}`
        }
        className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.02]"
        onClick={() => onOpenLightbox(trip)}
        onError={() => setFailedSrc(mediaUrl)}
      />
      {isFallback && (
        <span className="pointer-events-none absolute left-2 top-2 rounded-full border border-line bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
          Imagen ilustrativa
        </span>
      )}
    </div>
  );
}

export default function TempleTripsCarousel({ trips }: Props) {
  const activeTrips = useMemo(
    () =>
      [...trips]
        .filter((trip) => trip && trip.is_active !== false)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) || a.title.localeCompare(b.title)
        ),
    [trips]
  );

  const [expanded, setExpanded] = useState(false);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [lightboxTrip, setLightboxTrip] = useState<TempleTrip | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useBodyScrollLock(Boolean(lightboxTrip));

  useEffect(() => {
    if (!expanded) return;
    const track = trackRef.current;
    if (!track) return;

    const updateArrows = () => {
      const maxScroll = track.scrollWidth - track.clientWidth;
      setCanScrollPrev(track.scrollLeft > 4);
      setCanScrollNext(maxScroll > 4 && track.scrollLeft < maxScroll - 4);
    };

    updateArrows();
    track.addEventListener("scroll", updateArrows, { passive: true });
    window.addEventListener("resize", updateArrows);

    return () => {
      track.removeEventListener("scroll", updateArrows);
      window.removeEventListener("resize", updateArrows);
    };
  }, [expanded, activeTrips.length]);

  useEffect(() => {
    if (!expanded) return;
    let timeoutId: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      timeoutId = window.setTimeout(() => {
        panelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 50);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [expanded]);

  useEffect(() => {
    if (!lightboxTrip) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxTrip(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxTrip]);

  if (activeTrips.length === 0) return null;

  const hasMultipleTrips = activeTrips.length > 1;

  const scrollBySlide = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth, behavior: "smooth" });
  };

  const lightboxRealFlyerUrl = lightboxTrip?.flyer_url?.trim() || null;
  const lightboxIsFallback = Boolean(lightboxTrip && !lightboxRealFlyerUrl);
  const lightboxMediaUrl = lightboxTrip
    ? lightboxRealFlyerUrl ?? getFallbackTempleImage(lightboxTrip)
    : null;

  return (
    <section
      className="mx-auto mt-6 w-full max-w-2xl"
      aria-label="Viajes al templo"
    >
      <div className="rounded-2xl border border-line bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <MapPin className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-serif text-base font-bold text-emerald-900 sm:text-lg">
                Próximos viajes al templo
              </h2>
              <p className="text-xs text-slate-500">
                {activeTrips.length === 1
                  ? "1 viaje vigente"
                  : `${activeTrips.length} viajes vigentes`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls="temple-trips-panel"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:border-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 sm:min-h-10"
          >
            {expanded ? "Ocultar" : "Ver viajes"}
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>

        {expanded && (
          <div
            ref={panelRef}
            id="temple-trips-panel"
            className="scroll-mt-24 border-t border-line px-4 pb-4 pt-3 sm:px-5 sm:pb-5"
          >
            {hasMultipleTrips && (
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm text-slate-500">
                  Deslice para ver los demás viajes.
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => scrollBySlide(-1)}
                    disabled={!canScrollPrev}
                    aria-label="Viaje anterior"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-white text-emerald-800 transition hover:border-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:h-10 sm:w-10"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollBySlide(1)}
                    disabled={!canScrollNext}
                    aria-label="Viaje siguiente"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-white text-emerald-800 transition hover:border-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:h-10 sm:w-10"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>
              </div>
            )}

            <div
              ref={trackRef}
              className="flex snap-x snap-mandatory overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {activeTrips.map((trip) => (
                <div
                  key={trip.id}
                  className="w-full shrink-0 snap-center"
                >
                  <article className="mx-auto flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-slate-50/60 shadow-sm">
                    <TripMedia
                      trip={trip}
                      onOpenLightbox={(selectedTrip) =>
                        setLightboxTrip(selectedTrip)
                      }
                    />
                    <div className="flex flex-1 flex-col gap-1.5 p-4 sm:p-5">
                      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-semibold tabular-nums text-emerald-800">
                        <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                        {formatDateDMY(trip.date)}
                        {trip.time_range ? (
                          <>
                            <Clock className="ml-1 h-3.5 w-3.5 shrink-0" />
                            {trip.time_range}
                          </>
                        ) : null}
                      </p>
                      <h3 className="font-serif text-lg font-bold leading-snug text-emerald-950">
                        {trip.title}
                      </h3>
                      {trip.description ? (
                        <p className="text-sm leading-relaxed text-slate-600">
                          {trip.description}
                        </p>
                      ) : null}
                    </div>
                  </article>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {lightboxTrip && lightboxMediaUrl
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label={
                lightboxIsFallback
                  ? `Imagen ilustrativa de ${lightboxTrip.title}`
                  : `Flyer de ${lightboxTrip.title}`
              }
              onClick={() => setLightboxTrip(null)}
            >
              <button
                type="button"
                onClick={() => setLightboxTrip(null)}
                aria-label="Cerrar flyer"
                className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                <X className="h-5 w-5" />
              </button>
              <div
                className="flex max-h-[90dvh] w-full max-w-3xl flex-col items-center gap-3"
                onClick={(event) => event.stopPropagation()}
              >
                <img
                  src={lightboxMediaUrl}
                  alt={
                    lightboxIsFallback
                      ? `${lightboxTrip.title} - imagen ilustrativa`
                      : `Flyer de ${lightboxTrip.title}`
                  }
                  className="max-h-[78dvh] w-auto max-w-full rounded-xl bg-white object-contain shadow-2xl"
                />
                <div className="max-w-xl text-center text-white">
                  <p className="font-serif text-lg font-bold">
                    {lightboxTrip.title}
                  </p>
                  <p className="text-sm tabular-nums text-emerald-50">
                    {formatDateDMY(lightboxTrip.date)}
                    {lightboxTrip.time_range
                      ? ` · ${lightboxTrip.time_range}`
                      : ""}
                  </p>
                  {lightboxIsFallback && (
                    <p className="mt-1.5 inline-flex rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-medium text-emerald-50">
                      Imagen ilustrativa
                    </p>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </section>
  );
}
