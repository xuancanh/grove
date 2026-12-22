/** Libraries: every catalog Grove can search and open. A main place in both the sidebar and the phone's tab bar. */
import { ScreenHead, wrap } from '../components/ui';
import { Libraries } from '../components/Libraries';

export default function LibrariesPage() {
  return (
    <div className="grove-enter grove-page" style={wrap}>
      <ScreenHead bar title="Libraries" sub="Whole catalogs to search and read for free, inside Grove." />
      <Libraries />
    </div>
  );
}
