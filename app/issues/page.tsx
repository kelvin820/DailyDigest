import Link from 'next/link';
import {listIssues} from '../../lib/db/issues';
import {pageMember,demoMode} from '../../lib/auth/server';
import {taipeiDate} from '../../lib/content/metrics';
import {IssueCalendar} from '../../components/IssueCalendar';
import {WeeklyVocabularyDownloads} from '../../components/WeeklyVocabularyDownloads';
import {readerAccount,latestIssueDate} from '../../lib/reader/access';
import {canReadDate} from '../../lib/reader/access-policy';
import {accountsEnabled} from '../../lib/auth/config';
import {SiteFooter} from '../../components/SiteFooter';
export const dynamic='force-dynamic';
export default async function Archive(){
 await pageMember();const issues=await listIssues();
 if(demoMode())return <main className="panel"><Link href="/">← 返回閱讀</Link><h1>The archive</h1><p>虛構樣刊</p>{issues.map(i=><p key={i.issue_date}><Link href={'/issues/'+i.issue_date}>{i.issue_date} · 三種閱讀版本 · 樣刊</Link></p>)}</main>;
 const dates=issues.map(i=>i.issue_date),today=taipeiDate(),[account,latest]=await Promise.all([readerAccount(),latestIssueDate()]);
 const allowed=dates.filter(date=>!accountsEnabled()||canReadDate(account.plan,date,today,latest));
 return <main className="archive-room"><nav className="utility" aria-label="讀者導覽"><Link href="/">← 返回閱讀</Link><Link href="/account">{account.id?'我的帳號':'閱讀紀錄'}</Link></nav><h1>已出刊</h1>
 <p>{!accountsEnabled()?'選一個日期，重新讀那一天的世界。':account.plan==='guest'?'訪客可讀最新一期；免費登入可讀最近 7 天。':account.plan==='free'?'免費帳號可讀最近 7 天；付費會員可讀完整歷史期刊。':'可閱讀所有已出刊期刊。'}</p>
 <div className="archive-layout"><IssueCalendar dates={dates} allowedDates={allowed} today={today}/><section className="archive-list" aria-label="期刊清單"><h2>所有期刊</h2>{dates.length?dates.map((date,i)=><Link key={date} href={allowed.includes(date)?'/issues/'+date:'/account?locked=1&next='+encodeURIComponent('/issues/'+date)}><span>{date}</span><small>{allowed.includes(date)?(i===0?'最新一期 · ':'')+'三種閱讀版本':'🔒 '+(account.id?'付費會員':'登入後查看')}</small><span aria-hidden="true">↗</span></Link>):<p>目前尚無已出刊期刊。<Link href="/">閱讀試閱刊 →</Link></p>}</section></div><WeeklyVocabularyDownloads/><SiteFooter/></main>;
}
