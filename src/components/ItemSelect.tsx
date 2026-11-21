import React, { useState, useRef, useEffect } from 'react';
import { HELD_ITEMS, isItemLockedInRegMC, type HeldItem } from '../data/items';
import { Search, ChevronDown, Lock } from 'lucide-react';

interface ItemSelectProps {
  value: string;
  onChange: (itemId: string) => void;
  takenItemMap?: Record<string, string>; // itemId -> Pokemon name holding it
  enforceItemClause?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ItemSelect: React.FC<ItemSelectProps> = ({
  value,
  onChange,
  takenItemMap = {},
  enforceItemClause = true,
  className = '',
  style = {}
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedItem: HeldItem = HELD_ITEMS.find((item) => item.id === value) || {
    id: value || 'none',
    name: value ? value.replace(/_/g, ' ') : 'None',
    description: ''
  };
  const selectedIsLocked = Boolean(selectedItem.lockedInRegMC);

  const filteredItems = HELD_ITEMS.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleSelect = (itemId: string) => {
    if (isItemLockedInRegMC(itemId)) return;
    onChange(itemId);
    setIsOpen(false);
    setSearchQuery('');
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', ...style }} className={className}>
      <div
        className="input-base"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.4rem',
          cursor: 'pointer',
          padding: '0.58rem 0.9rem',
          minHeight: '38px',
          width: '100%'
        }}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flex: 1 }}>
          <span
            style={{
              fontSize: '0.82rem',
              fontWeight: 600,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: selectedIsLocked ? '#fca5a5' : undefined
            }}
          >
            {selectedItem.name}
          </span>
          {selectedIsLocked && (
            <span
              title={selectedItem.lockReason || 'Locked out in Regulation Set M-C'}
              style={{
                fontSize: '0.6rem',
                fontWeight: 700,
                letterSpacing: '0.02em',
                color: '#fbbf24',
                backgroundColor: 'rgba(239, 68, 68, 0.16)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                borderRadius: '999px',
                padding: '0.08rem 0.35rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.2rem',
                flexShrink: 0,
                whiteSpace: 'nowrap'
              }}
            >
              <Lock size={9} /> LOCKED
            </span>
          )}
        </div>
        <ChevronDown size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      </div>

      {isOpen && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            width: '280px',
            zIndex: 9999,
            marginTop: '0.25rem',
            padding: '0.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            boxShadow: '0 10px 25px rgba(0,0,0,0.7)',
            backgroundColor: '#0f172a',
            border: '1px solid rgba(255,255,255,0.15)'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ position: 'relative' }}>
            <Search
              size={12}
              style={{
                position: 'absolute',
                left: '0.5rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)'
              }}
            />
            <input
              type="text"
              placeholder="Search items..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-base"
              style={{ paddingLeft: '1.5rem', fontSize: '0.75rem', width: '100%' }}
              autoFocus
            />
          </div>

          <div
            style={{
              maxHeight: '180px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.25rem'
            }}
          >
            {filteredItems.length > 0 ? (
              filteredItems.map((item) => {
                const isCurrent = item.id === value;
                const isLockedRegMC = Boolean(item.lockedInRegMC);
                const heldBy = enforceItemClause && item.id !== 'none' && !isCurrent && !isLockedRegMC
                  ? takenItemMap[item.id]
                  : null;
                const isDisabled = isLockedRegMC || Boolean(heldBy);
                const tooltip = isLockedRegMC
                  ? item.lockReason || 'Locked out in Regulation Set M-C'
                  : heldBy
                    ? `Item Clause: Already held by ${heldBy}`
                    : item.description;

                return (
                  <div
                    key={item.id}
                    aria-disabled={isDisabled}
                    onClick={() => {
                      if (!isDisabled) handleSelect(item.id);
                    }}
                    title={tooltip}
                    style={{
                      padding: '0.4rem 0.5rem',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      borderRadius: 'var(--radius-sm)',
                      cursor: isDisabled ? 'not-allowed' : 'pointer',
                      backgroundColor: isLockedRegMC
                        ? 'rgba(239, 68, 68, 0.06)'
                        : isCurrent
                          ? 'var(--primary)'
                          : 'transparent',
                      color: isDisabled ? 'rgba(255,255,255,0.4)' : isCurrent ? '#fff' : 'var(--text)',
                      opacity: isDisabled ? 0.72 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.4rem',
                      transition: 'background 0.2s'
                    }}
                    onMouseOver={(e) => {
                      if (!isCurrent && !isDisabled) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)';
                    }}
                    onMouseOut={(e) => {
                      if (!isCurrent && !isDisabled) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {item.id === 'none' ? 'None (No Item)' : item.name}
                    </span>
                    {isLockedRegMC ? (
                      <span
                        style={{
                          fontSize: '0.6rem',
                          fontWeight: 700,
                          letterSpacing: '0.02em',
                          color: '#fbbf24',
                          backgroundColor: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(245, 158, 11, 0.42)',
                          borderRadius: '999px',
                          padding: '0.1rem 0.4rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          flexShrink: 0,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <Lock size={10} /> LOCKED · REG M-C
                      </span>
                    ) : heldBy ? (
                      <span
                        style={{
                          fontSize: '0.65rem',
                          color: '#f87171',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          marginLeft: '0.5rem',
                          flexShrink: 0
                        }}
                      >
                        <Lock size={10} /> Held by {heldBy}
                      </span>
                    ) : null}
                  </div>
                );
              })
            ) : (
              <div style={{ padding: '0.5rem', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                No items found.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
