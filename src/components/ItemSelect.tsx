import React, { useState, useRef, useEffect } from 'react';
import { HELD_ITEMS, isItemLockedInRegMC, type HeldItem } from '../data/items';
import { Search, ChevronDown, Lock } from 'lucide-react';
import '../styles/teambuilder.css';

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
  style,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedItem: HeldItem = HELD_ITEMS.find((item) => item.id === value) || {
    id: value || 'none',
    name: value ? value.replace(/_/g, ' ') : 'None',
    description: '',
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
    <div ref={containerRef} style={style} className={`item-select-root ${className}`}>
      <div
        className="item-select-trigger"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
      >
        <div className="item-select-trigger-main">
          <span className={`item-select-value ${selectedIsLocked ? 'is-locked' : ''}`}>
            {selectedItem.name}
          </span>
          {selectedIsLocked && (
            <span
              className="item-lock-pill"
              title={selectedItem.lockReason || 'Locked out in Regulation Set M-C'}
            >
              <Lock size={9} /> LOCKED
            </span>
          )}
        </div>
        <ChevronDown size={15} className="item-select-caret" />
      </div>

      {isOpen && (
        <div
          className="item-select-menu"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="item-select-search-wrap">
            <Search size={12} className="item-select-search-icon" />
            <input
              type="text"
              placeholder="Search items..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="item-select-search-input"
              autoFocus
            />
          </div>

          <div className="item-select-list">
            {filteredItems.length > 0 ? (
              filteredItems.map((item) => {
                const isCurrent = item.id === value;
                const isLockedRegMC = Boolean(item.lockedInRegMC);
                const heldBy =
                  enforceItemClause && item.id !== 'none' && !isCurrent && !isLockedRegMC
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
                    className={`item-select-option ${isCurrent ? 'is-current' : ''} ${
                      isDisabled ? 'is-disabled' : ''
                    } ${isLockedRegMC ? 'is-locked-reg' : ''}`}
                  >
                    <span className="item-select-option-name">
                      {item.id === 'none' ? 'None (No Item)' : item.name}
                    </span>
                    {isLockedRegMC ? (
                      <span className="item-lock-pill">
                        <Lock size={10} /> LOCKED · REG M-C
                      </span>
                    ) : heldBy ? (
                      <span className="item-select-held-tag">
                        <Lock size={10} /> Held by {heldBy}
                      </span>
                    ) : null}
                  </div>
                );
              })
            ) : (
              <div className="item-select-empty">No items found.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
