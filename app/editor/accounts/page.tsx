import Link from 'next/link';
import {ReaderAccountsSetup} from '../../../components/ReaderAccountsSetup';
export default function ReaderAccountsAdmin(){
 return <main className="panel"><Link href="/editor">← 編輯室</Link><h1>讀者帳號設定</h1><ReaderAccountsSetup/></main>;
}
