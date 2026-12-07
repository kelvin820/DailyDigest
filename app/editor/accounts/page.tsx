import Link from 'next/link';
import {ReaderAccountsSetup} from '../../../components/ReaderAccountsSetup';
import {editorOwnerPageGuard} from '../../../lib/reader/editor-page';
export const dynamic='force-dynamic';
export default async function ReaderAccountsAdmin(){await editorOwnerPageGuard();
 return <main className="panel"><Link href="/editor">← 編輯室</Link><h1>讀者帳號設定</h1><ReaderAccountsSetup/></main>;
}
