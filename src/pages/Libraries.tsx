/** Libraries: every catalog Grove can search and open. In the sidebar on desktop, reached from Discover on phones. */
import { useNavigate } from 'react-router-dom';
import { ScreenHead, useIsPhone, wrap } from '../components/ui';
import { Libraries } from '../components/Libraries';

export default function LibrariesPage() {
  const navigate = useNavigate();
  const phone = useIsPhone();
  return (
    <div className="grove-enter grove-page" style={wrap}>
      <ScreenHead bar title="Libraries" sub="Whole catalogs to search and read for free, inside Grove."
        back={phone ? { label: 'Discover', onClick: () => navigate('/discover') } : undefined} />
      <Libraries />
    </div>
  );
}
