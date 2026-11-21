import { App } from './App';
import { SharePage } from './share/SharePage';

/** `/p/{id}` where the id is 12 base32 characters; any other path is the editor. */
const SHARE_PATH = /^\/p\/([a-z2-7]{12})$/;

export interface RootProps {
  readonly pathname: string;
}

export function Root({ pathname }: RootProps) {
  const match = SHARE_PATH.exec(pathname);
  const id = match?.[1];
  return id !== undefined ? <SharePage id={id} /> : <App />;
}
