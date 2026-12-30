import { useState, useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChevronDown, Check, Plus, X } from 'lucide-react';
import { useInstrumentation, INSTRUMENT_TYPES } from '../../context/InstrumentationContext';
import {
  InstrumentIcon,
  InterfaceIcon,
  InstrumentationHeader,
  InstrumentationFooterNav,
} from '../../components/InstrumentationShared';

const CHANNEL_INTERFACES = Array.from(
  new Set([
    'Vibrating wire',
    'RS485 / Modbus',
    '4-20 mA',
    'Digital',
    'Pulse counter',
    'Analog',
    'SDI-12',
    'Thermistor',
    'Wheatstone bridge',
    'Potentiometric',
    ...INSTRUMENT_TYPES.flatMap(t => t.compatibleInterfaces || []),
  ])
);

const INTERFACE_OPTIONS = [
  { value: '', label: '-- None --' },
  ...CHANNEL_INTERFACES.map(iface => ({ value: iface, label: iface })),
];

/** Accessible custom select for datalogger channel interfaces with per-option icons. */
function InterfaceSelect({ value, onChange, channelLabel }) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUp(spaceBelow < 260 && rect.top > 260);
    }
    setOpen(prev => !prev);
  };

  const selectedOption =
    INTERFACE_OPTIONS.find(opt => opt.value === (value || '')) || INTERFACE_OPTIONS[0];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${channelLabel} Interface`}
        onClick={toggleOpen}
        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 transition-colors flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <InterfaceIcon type={selectedOption.value} size="xs" />
          <span className={`truncate ${selectedOption.value ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>
            {selectedOption.label}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={`${channelLabel} Interface Options`}
          className={`absolute left-0 right-0 z-30 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 ${
            openUp ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {INTERFACE_OPTIONS.map(opt => {
            const isSelected = opt.value === (value || '');
            return (
              <li key={opt.value || '__none__'} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <InterfaceIcon type={opt.value} size="xs" />
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function ChannelMappingPage() {
  const {
    projectContext,
    dataloggers,
    selectedDatalogger,
    setSelectedDatalogger,
    channels,
    instruments,
    refreshInstrumentation,
    assignChannelInstrument,
    assignChannelInterface,
    addChannelSlot,
    saveChannelMappings,
  } = useInstrumentation();

  useEffect(() => {
    refreshInstrumentation();
  }, [refreshInstrumentation]);

  const location = useLocation();
  const [searchParams] = useSearchParams();
  const requestedDatalogger = String(
    searchParams.get('datalogger') || location.state?.dataloggerId || ''
  ).trim();
  const appliedRouteLoggerRef = useRef('');

  useEffect(() => {
    if (!requestedDatalogger) return;
    const reqUpper = requestedDatalogger.toUpperCase();
    const match = (dataloggers || []).find(
      d =>
        String(d.deviceCode || '').toUpperCase() === reqUpper ||
        String(d.id || '').toUpperCase() === reqUpper
    );
    const resolvedValue = match ? (match.deviceCode || String(match.id)) : '';
    if (!resolvedValue) return;
    if (appliedRouteLoggerRef.current === reqUpper && selectedDatalogger) return;
    appliedRouteLoggerRef.current = reqUpper;
    if (String(selectedDatalogger || '').toUpperCase() !== resolvedValue.toUpperCase()) {
      setSelectedDatalogger(resolvedValue);
    }
  }, [requestedDatalogger, dataloggers, selectedDatalogger, setSelectedDatalogger]);

  const [savedMsg, setSavedMsg] = useState('');
  const [revealedChannels, setRevealedChannels] = useState([]);

  useEffect(() => {
    setRevealedChannels([]);
  }, [selectedDatalogger]);

  const loggerOptions = dataloggers || [];
  const isChannelAssigned = (ch) => Boolean(ch.instrumentId && ch.instrumentId !== 'Unassigned');
  const assignedCount = channels.filter(isChannelAssigned).length;
  const visibleChannels = channels.filter(
    ch => isChannelAssigned(ch) || revealedChannels.includes(ch.channel)
  );

  const handleAddChannel = () => {
    const nextUnassigned = channels.find(
      ch => !isChannelAssigned(ch) && !revealedChannels.includes(ch.channel)
    );
    if (nextUnassigned) {
      setRevealedChannels(prev => [...prev, nextUnassigned.channel]);
      return;
    }
    const createdName = addChannelSlot();
    if (createdName) {
      setRevealedChannels(prev => (prev.includes(createdName) ? prev : [...prev, createdName]));
    }
  };

  const handleRemoveChannelCard = (channelName) => {
    assignChannelInstrument(channelName, 'Unassigned');
    assignChannelInterface(channelName, '');
    setRevealedChannels(prev => prev.filter(c => c !== channelName));
  };

  const handleInstrumentChange = (channelName, value) => {
    if (value === 'Unassigned') {
      setRevealedChannels(prev => (prev.includes(channelName) ? prev : [...prev, channelName]));
    }
    assignChannelInstrument(channelName, value);
  };

  const handleSavePreview = async () => {
    try {
      const res = await saveChannelMappings();
      if (res?.ok) {
        setRevealedChannels([]);
      }
      setSavedMsg(res?.ok ? `Channel mapping saved for ${selectedDatalogger}.` : (res?.error || 'Failed to save mapping.'));
    } catch (err) {
      setSavedMsg(err.message || 'Error saving channel mapping.');
    }
    setTimeout(() => setSavedMsg(''), 3500);
  };

  const selectCls =
    'w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 transition-colors';

  return (
    <div className="space-y-4 font-sans">
      <InstrumentationHeader
        breadcrumb="Instrumentation / Channel Mapping"
        title="Channel Mapping"
        subtitle="Assign compatible instruments to the datalogger inputs."
        projectContext={projectContext}
      />

      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-700/70">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <InstrumentIcon type="device" size="sm" />
              <span>{selectedDatalogger || 'NO DATALOGGER'} · {channels.length}-CHANNEL DATALOGGER</span>
            </div>
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800/60">
              {assignedCount} / {channels.length} Assigned
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="hidden sm:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
              Step 2 of 5
            </span>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Datalogger:</label>
            <select
              value={selectedDatalogger}
              onChange={e => setSelectedDatalogger(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500"
            >
              {loggerOptions.length === 0 ? (
                <option value="">No dataloggers registered</option>
              ) : (
                loggerOptions.map(d => {
                  const dCode = d.deviceCode || String(d.id);
                  return (
                    <option key={d.id} value={dCode}>
                      {dCode}{d.name ? ` — ${d.name}` : d.deviceModel ? ` (${d.deviceModel})` : ''}
                    </option>
                  );
                })
              )}
            </select>
            <button
              type="button"
              onClick={handleAddChannel}
              disabled={!selectedDatalogger}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Channel</span>
            </button>
          </div>
        </div>

        {/* 2-Column Compact Channel Grid (Assigned + Added Channels Only) */}
        {visibleChannels.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30 p-8 text-center space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No sensors assigned to <span className="font-semibold text-slate-700 dark:text-slate-200">{selectedDatalogger || 'this datalogger'}</span> yet.
            </p>
            <button
              type="button"
              onClick={handleAddChannel}
              disabled={!selectedDatalogger}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Channel</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {visibleChannels.map(ch => {
              const assignedInst = instruments.find(
                i => String(i.instrumentCode || i.id) === String(ch.instrumentId) || String(i.id) === String(ch.instrumentId)
              );
              const selectedInstValue = assignedInst
                ? (assignedInst.instrumentCode || String(assignedInst.id))
                : (ch.instrumentId || 'Unassigned');
              const isAssigned = isChannelAssigned(ch);

              return (
                <div
                  key={ch.channel}
                  className={`rounded-xl border p-3.5 transition-colors space-y-2.5 ${
                    isAssigned
                      ? 'border-blue-200/90 dark:border-blue-800/60 bg-blue-50/25 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold font-mono ${
                        isAssigned
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}>
                        {ch.channel}
                      </span>
                      <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                        isAssigned
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isAssigned ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                        {isAssigned ? 'Connected' : 'Pending Assignment'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      {assignedInst && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {assignedInst.type}
                        </span>
                      )}
                      <button
                        type="button"
                        title={isAssigned ? `Unassign ${ch.channel}` : `Remove ${ch.channel}`}
                        onClick={() => handleRemoveChannelCard(ch.channel)}
                        className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Interface
                      </label>
                      <InterfaceSelect
                        value={ch.interfaceType || ''}
                        channelLabel={ch.channel}
                        onChange={val => assignChannelInterface(ch.channel, val)}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Assigned Instrument
                      </label>
                      <div className="flex items-center gap-2">
                        {assignedInst && <InstrumentIcon type={assignedInst.type} size="sm" />}
                        <select
                          value={selectedInstValue}
                          onChange={e => handleInstrumentChange(ch.channel, e.target.value)}
                          className={selectCls}
                        >
                          <option value="Unassigned">Unassigned</option>
                          {ch.instrumentId && ch.instrumentId !== 'Unassigned' && !assignedInst && (
                            <option value={ch.instrumentId}>{ch.instrumentId}</option>
                          )}
                          {instruments.map(inst => {
                            const instCode = inst.instrumentCode || String(inst.id);
                            return (
                              <option key={inst.id} value={instCode}>
                                {instCode}{inst.type ? ` (${inst.type})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Only compatible instruments should appear in the channel selection in production.
        </p>
      </div>

      <InstrumentationFooterNav
        prevPath="/instrumentation/registration"
        nextPath="/instrumentation/calibration"
        onSavePreview={handleSavePreview}
        savedMessage={savedMsg}
      />
    </div>
  );
}
