/** Discover: published and selected reading lists. The catalogs have their own page, Libraries, and the reader's own lists live under Your reading. */
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store';
import { I } from '../components/icons';
import { secondaryBtn } from '../components/ui';
import { UploadModal } from '../components/UploadModal';
import { ListPage } from '../components/CollectionKit';
import { CuratedReading } from '../components/curated/CuratedReading';
import { useLists } from '../components/AddToList';

export default function Discover() {
  const { refreshLibrary } = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const lists = useLists();
  const [adding, setAdding] = useState(false);

  // Both used to be tabs of this page; keep links to them working.
  const tab = params.get('tab');
  if (tab === 'libraries') return <Navigate to="/libraries" replace />;
  if (tab === 'yours') return <Navigate to="/library" replace />;

  return (
    <ListPage>
      <header className="cr-heading" style={{ marginBottom: 24 }}>
        <h1>Discover</h1>
        <button type="button" className="press" style={secondaryBtn} aria-label="Add a paper or book from a file or link" title="Add a paper or book from a file or link" onClick={() => setAdding(true)}>
          <I.upload size={16} /><span>File or link</span>
        </button>
      </header>
      {/* Libraries has no room in the phone's tab bar. */}
      <Link to="/libraries" className="cr-libraries">
        <I.building size={20} />
        <span><b>Libraries</b><small>Papers, open books and Project Gutenberg</small></span>
        <I.chevron size={16} />
      </Link>
      <CuratedReading lists={lists} />
      {adding && <UploadModal onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); refreshLibrary(); navigate(`/book/${id}`); }}
        onPaper={(id) => { setAdding(false); navigate(`/paper/${id}`); }} />}
    </ListPage>
  );
}
