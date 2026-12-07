import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import IconButton from './IconButton';
import { NextIcon, PreviousIcon } from './Icons';

const Wrapper = styled.div`
  align-items: center;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 30px;
  gap: 4px;
  min-width: 0;
  width: 100%;
  & > button:disabled { visibility: hidden; }
`;
const Track = styled.div`
  align-items: center;
  display: flex;
  gap: 12px;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  position: relative;
  scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
  & > * { flex-shrink: 0; }
`;

export default function HorizontalGallery({ children, label }) {
  const track = useRef();
  const [edges, setEdges] = useState({ start: true, end: true });
  const updateEdges = useCallback(() => {
    const node = track.current;
    const start = node.scrollLeft <= 1;
    const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
    setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
  }, []);
  useLayoutEffect(() => {
    updateEdges();
    const observer = new ResizeObserver(updateEdges);
    observer.observe(track.current);
    for (const child of track.current.children) observer.observe(child);
    return () => observer.disconnect();
  }, [children, updateEdges]);
  const scroll = direction => track.current.scrollBy({
    left: direction * track.current.clientWidth * 0.8,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  });
  return <Wrapper onClick={event => event.stopPropagation()}>
    <IconButton borderless marginless aria-label={`Previous ${label}`} disabled={edges.start} onClick={() => scroll(-1)}><PreviousIcon /></IconButton>
    <Track ref={track} role="group" aria-label={label} onScroll={updateEdges}>{children}</Track>
    <IconButton borderless marginless aria-label={`Next ${label}`} disabled={edges.end} onClick={() => scroll(1)}><NextIcon /></IconButton>
  </Wrapper>;
}
