import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { PublicIssue } from '../../shared/types.ts';
import { STATUS_COLORS } from './StatusText.tsx';

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

interface IssuesMapProps {
  issues: PublicIssue[];
  selectedIssueId?: string | null;
  onSelectIssue?: (issueId: string) => void;
  heightClass?: string;
}

export function IssuesMap({
  issues,
  selectedIssueId,
  onSelectIssue,
  heightClass = 'h-[420px]',
}: IssuesMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectIssue);

  useEffect(() => {
    onSelectRef.current = onSelectIssue;
  }, [onSelectIssue]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [51.5068, -0.1255],
      zoom: 14,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const bounds: L.LatLngExpression[] = [];

    for (const issue of issues) {
      const color = STATUS_COLORS[issue.status];
      const isSelected = selectedIssueId === issue.id;
      const marker = L.circleMarker([issue.latitude, issue.longitude], {
        radius: isSelected ? 11 : 8,
        fillColor: color,
        color: isSelected ? '#0F172A' : '#FFFFFF',
        weight: isSelected ? 3 : 2,
        opacity: 1,
        fillOpacity: 0.92,
      });

      const popupHtml = `
        <div style="min-width:190px;max-width:250px;">
          <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#475569;margin-bottom:4px;">${escapeHtml(issue.id)}</div>
          <div style="font-weight:600;font-size:13px;color:#0f172a;line-height:1.35;margin-bottom:4px;">${escapeHtml(issue.title)}</div>
          <div style="font-size:12px;color:#334155;margin-bottom:6px;">
            ${escapeHtml(issue.category)} · ${escapeHtml(issue.status)} · ${issue.supporters} supporter${issue.supporters === 1 ? '' : 's'}
          </div>
          <a href="/track?id=${encodeURIComponent(issue.id)}" style="font-size:12px;font-weight:600;color:#1d4ed8;text-decoration:underline;">View status & details</a>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        if (onSelectRef.current) {
          onSelectRef.current(issue.id);
        }
      });

      marker.addTo(layer);
      bounds.push([issue.latitude, issue.longitude]);
    }

    if (selectedIssueId) {
      const match = issues.find((i) => i.id === selectedIssueId);
      if (match) {
        map.panTo([match.latitude, match.longitude], { animate: true });
      }
    } else if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 15 });
    }
  }, [issues, selectedIssueId]);

  return (
    <div
      className={`relative isolate overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Interactive map of reported civic issues"
      />
    </div>
  );
}

interface LocationPickerMapProps {
  latitude: number;
  longitude: number;
  onChange: (lat: number, lng: number) => void;
  heightClass?: string;
}

export function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  heightClass = 'h-[320px]',
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const pinIcon = L.divIcon({
      className: '',
      html: `<svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 6px rgba(15,23,42,0.32));">
        <path d="M16 1C8.268 1 2 7.268 2 15C2 25.5 16 38.5 16 38.5C16 38.5 30 25.5 30 15C30 7.268 23.732 1 16 1Z" fill="#1D4ED8" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="16" cy="15" r="5" fill="#FFFFFF"/>
      </svg>`,
      iconSize: [32, 40],
      iconAnchor: [16, 39],
    });

    const map = L.map(containerRef.current, {
      center: [latitude, longitude],
      zoom: 15,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([latitude, longitude], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });

    map.on('click', (event: L.LeafletMouseEvent) => {
      const nextLat = Number(event.latlng.lat.toFixed(6));
      const nextLng = Number(event.latlng.lng.toFixed(6));
      marker.setLatLng([nextLat, nextLng]);
      onChangeRef.current(nextLat, nextLng);
    });

    markerRef.current = marker;
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const current = marker.getLatLng();
    if (
      Math.abs(current.lat - latitude) > 0.00001 ||
      Math.abs(current.lng - longitude) > 0.00001
    ) {
      marker.setLatLng([latitude, longitude]);
      map.panTo([latitude, longitude], { animate: true });
    }
  }, [latitude, longitude]);

  return (
    <div
      className={`relative isolate overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Map picker: click anywhere or drag the pin to place the issue location"
      />
    </div>
  );
}
