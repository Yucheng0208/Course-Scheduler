#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString *L(NSString *zh, NSString *cn, NSString *en, NSString *vi, NSString *hi) {
  NSString *l = NSLocale.preferredLanguages.firstObject ?: @"en";
  if ([l hasPrefix:@"zh-Hans"] || [l hasPrefix:@"zh-CN"]) return cn;
  return [l hasPrefix:@"zh"] ? zh : [l hasPrefix:@"vi"] ? vi : [l hasPrefix:@"hi"] ? hi : en;
}

@interface App : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate>
@property NSWindow *win;
@property WKWebView *web;
@property NSURL *start;
@property BOOL closing;
@end

@implementation App
- (void)applicationDidFinishLaunching:(NSNotification *)n {
  WKWebViewConfiguration *c = [WKWebViewConfiguration new];
  [c.userContentController addScriptMessageHandler:self name:@"host"];
  [c.userContentController addUserScript:[[WKUserScript alloc] initWithSource:@"window.print=()=>webkit.messageHandlers.host.postMessage('print')" injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
  NSRect r = NSMakeRect(0, 0, 1360, 900);
  self.web = [[WKWebView alloc] initWithFrame:r configuration:c];
  self.web.navigationDelegate = self; self.web.UIDelegate = self;
  self.win = [[NSWindow alloc] initWithContentRect:r styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
  self.win.releasedWhenClosed = NO; self.win.minSize = NSMakeSize(900, 600); self.win.delegate = self; self.win.contentView = self.web;
  self.win.title = L(@"排課系統", @"排课系统", @"Course Scheduler", @"Hệ thống xếp thời khóa biểu", @"समय-सारणी प्रणाली");
  [self.win center]; [self.win setFrameAutosaveName:@"main"];
  [self.web addObserver:self forKeyPath:@"title" options:0 context:nil];
  [self.web loadRequest:[NSURLRequest requestWithURL:self.start]];
  [self.win makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES];
}
- (void)observeValueForKeyPath:(NSString *)k ofObject:(id)o change:(NSDictionary *)c context:(void *)x { if (self.web.title.length) self.win.title = self.web.title; }
- (BOOL)window:(NSWindow *)w shouldPopUpDocumentPathMenu:(NSMenu *)m { return NO; }
- (BOOL)window:(NSWindow *)w shouldDragDocumentWithEvent:(NSEvent *)e from:(NSPoint)p withPasteboard:(NSPasteboard *)b { return NO; }
- (BOOL)applicationSupportsSecureRestorableState:(NSApplication *)a { return YES; }
- (BOOL)applicationShouldHandleReopen:(NSApplication *)a hasVisibleWindows:(BOOL)v { [self.win makeKeyAndOrderFront:nil]; return YES; }

/* 關閉前先確定存好 */
- (void)finish:(void (^)(BOOL))done {
  if (self.closing) return done(YES);
  [self.web callAsyncJavaScript:@"return window.排課 ? await window.排課.flush() : 'ok'" arguments:@{} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id v, NSError *e) {
    if (e || [v isEqual:@"ok"]) { self.closing = YES; return done(YES); }
    NSAlert *a = [NSAlert new]; BOOL form = [v isEqual:@"form"];
    a.messageText = form ? L(@"編輯視窗還沒按「儲存」", @"编辑窗口还没按“保存”", @"The open form has not been saved", @"Biểu mẫu đang mở chưa được lưu", @"खुला फ़ॉर्म सेव नहीं हुआ है") : L(@"還有修改沒有存好", @"还有修改没有保存好", @"Some changes could not be saved", @"Một số thay đổi chưa lưu được", @"कुछ बदलाव सेव नहीं हो सके");
    a.informativeText = L(@"現在關閉會遺失這些內容。", @"现在关闭会丢失这些内容。", @"Closing now will lose them.", @"Đóng bây giờ sẽ mất các nội dung này.", @"अभी बंद करने पर ये खो जाएँगे।");
    [a addButtonWithTitle:L(@"回去編輯", @"返回编辑", @"Keep Editing", @"Tiếp tục sửa", @"संपादन जारी रखें")]; [a addButtonWithTitle:L(@"直接關閉", @"直接关闭", @"Close Anyway", @"Vẫn đóng", @"फिर भी बंद करें")];
    BOOL ok = [a runModal] == NSAlertSecondButtonReturn; self.closing = ok; done(ok);
  }];
}
- (BOOL)windowShouldClose:(NSWindow *)w { [NSApp terminate:nil]; return NO; }
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)a { [self finish:^(BOOL ok) { [NSApp replyToApplicationShouldTerminate:ok]; }]; return NSTerminateLater; }

/* 列印：A4 直式，邊界由頁面樣式決定 */
- (void)userContentController:(WKUserContentController *)u didReceiveScriptMessage:(WKScriptMessage *)m {
  if ([m.body hasPrefix:@"icon:"]) { // 標題列的小圖示：自訂校徽優先，否則用程式圖示
    NSURL *u = [m.body length] > 5 ? [NSURL URLWithString:[m.body substringFromIndex:5]] : nil; NSData *b = [u.scheme isEqual:@"data"] ? [NSData dataWithContentsOfURL:u] : nil;
    NSImage *i = (b ? [[NSImage alloc] initWithData:b] : nil) ?: [NSApp.applicationIconImage copy]; CGFloat k = 16 / MAX(1, i.size.height); i.size = NSMakeSize(MIN(40, i.size.width * k), 16);
    self.win.representedURL = self.start; NSButton *q = [self.win standardWindowButton:NSWindowDocumentIconButton]; q.image = i; return;
  }
  if (![m.body isEqual:@"print"]) return;
  NSPrintInfo *p = [NSPrintInfo.sharedPrintInfo copy];
  p.paperSize = NSMakeSize(595.28, 841.89); p.orientation = NSPaperOrientationPortrait;
  p.topMargin = p.bottomMargin = p.leftMargin = p.rightMargin = 28.35;
  p.horizontallyCentered = p.verticallyCentered = NO;
#ifdef TESTHOOK
  p.jobDisposition = NSPrintSaveJob; p.dictionary[NSPrintJobSavingURL] = [NSURL fileURLWithPath:@(getenv("PAIKE_PRINT"))];
#endif
  NSPrintOperation *op = [self.web printOperationWithPrintInfo:p];
  op.view.frame = NSMakeRect(0, 0, 595.28, 841.89);
#ifdef TESTHOOK
  op.showsPrintPanel = op.showsProgressPanel = NO;
#else
  op.printPanel.options |= NSPrintPanelShowsPaperSize | NSPrintPanelShowsOrientation;
#endif
  [op runOperationModalForWindow:self.win delegate:nil didRunSelector:nil contextInfo:nil];
}

/* 只在自己的頁面內瀏覽；匯出的檔案由使用者選位置 */
- (void)webView:(WKWebView *)w decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))d {
  if (a.shouldPerformDownload) return d(WKNavigationActionPolicyDownload);
  NSURL *u = a.request.URL;
  if (a.navigationType == WKNavigationTypeLinkActivated && [u.scheme isEqual:@"https"] && [u.host isEqual:@"github.com"]) { [NSWorkspace.sharedWorkspace openURL:u]; return d(WKNavigationActionPolicyCancel); } // 作者連結用預設瀏覽器開
  d([u.host isEqual:self.start.host] && [u.port isEqual:self.start.port] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)w navigationAction:(WKNavigationAction *)a didBecomeDownload:(WKDownload *)d { d.delegate = self; }
- (void)download:(WKDownload *)d decideDestinationUsingResponse:(NSURLResponse *)r suggestedFilename:(NSString *)n completionHandler:(void (^)(NSURL *))done {
#ifdef TESTHOOK
  return done([NSURL fileURLWithPath:[@(getenv("PAIKE_PRINT")) stringByAppendingString:@".xlsx"]]);
#endif
  NSSavePanel *p = [NSSavePanel savePanel]; p.nameFieldStringValue = n;
  [p beginSheetModalForWindow:self.win completionHandler:^(NSModalResponse r) {
    if (r != NSModalResponseOK) return done(nil);
    [NSFileManager.defaultManager removeItemAtURL:p.URL error:nil]; done(p.URL); // 儲存面板已問過是否取代
  }];
}
- (void)download:(WKDownload *)d didFailWithError:(NSError *)e resumeData:(NSData *)x { if (e.code != NSURLErrorCancelled) [[NSAlert alertWithError:e] runModal]; }
- (void)webView:(WKWebView *)w runOpenPanelWithParameters:(WKOpenPanelParameters *)q initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(NSArray<NSURL *> *))done {
  NSOpenPanel *p = [NSOpenPanel openPanel]; p.allowsMultipleSelection = q.allowsMultipleSelection; p.canChooseDirectories = q.allowsDirectories;
  [p beginSheetModalForWindow:self.win completionHandler:^(NSModalResponse r) { done(r == NSModalResponseOK ? p.URLs : nil); }];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)w { [w loadRequest:[NSURLRequest requestWithURL:self.start]]; }
#ifdef TESTHOOK
- (void)webView:(WKWebView *)w didFinishNavigation:(WKNavigation *)n {
  if (![w.URL.path isEqual:@"/"]) return; NSString *js = [NSString stringWithContentsOfFile:@(getenv("PAIKE_JS")) encoding:NSUTF8StringEncoding error:nil];
  [w callAsyncJavaScript:js arguments:@{} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id v, NSError *e) { fprintf(stderr, "TEST %s\n", (e ? e.description : [v description]).UTF8String); }];
}
#endif
- (void)printPage:(id)s { [self.web evaluateJavaScript:@"dispatchEvent(new KeyboardEvent('keydown',{key:'p',metaKey:true}))" completionHandler:nil]; }
- (void)undoAll:(id)s {
  [self.web evaluateJavaScript:@"/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)" completionHandler:^(id v, NSError *e) {
    if ([v boolValue]) [self.web.undoManager undo]; else [self.web evaluateJavaScript:@"dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true}))" completionHandler:nil];
  }];
}
@end

static App *app;

static NSMenu *sub(NSMenu *bar, NSString *t) { NSMenuItem *i = [bar addItemWithTitle:t action:nil keyEquivalent:@""]; NSMenu *m = [[NSMenu alloc] initWithTitle:t]; i.submenu = m; return m; }

void runApp(const char *url) {
  @autoreleasepool {
    [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    app = [App new]; app.start = [NSURL URLWithString:@(url)]; NSApp.delegate = app;
    NSMenu *bar = [NSMenu new], *m = sub(bar, @""); NSString *name = L(@"排課系統", @"排课系统", @"Course Scheduler", @"Hệ thống xếp thời khóa biểu", @"समय-सारणी प्रणाली");
    [m addItemWithTitle:[L(@"關於", @"关于", @"About ", @"Giới thiệu ", @"परिचय: ") stringByAppendingString:name] action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
    [m addItem:NSMenuItem.separatorItem]; [m addItemWithTitle:L(@"隱藏", @"隐藏", @"Hide", @"Ẩn", @"छिपाएँ") action:@selector(hide:) keyEquivalent:@"h"];
    [m addItemWithTitle:L(@"結束", @"退出", @"Quit", @"Thoát", @"बाहर निकलें") action:@selector(terminate:) keyEquivalent:@"q"];
    m = sub(bar, L(@"檔案", @"文件", @"File", @"Tệp", @"फ़ाइल")); [m addItemWithTitle:L(@"列印課表…", @"打印课表…", @"Print Timetables…", @"In thời khóa biểu…", @"समय-सारणी प्रिंट करें…") action:@selector(printPage:) keyEquivalent:@"p"].target = app;
    [m addItemWithTitle:L(@"關閉視窗", @"关闭窗口", @"Close Window", @"Đóng cửa sổ", @"विंडो बंद करें") action:@selector(performClose:) keyEquivalent:@"w"];
    m = sub(bar, L(@"編輯", @"编辑", @"Edit", @"Sửa", @"संपादन")); [m addItemWithTitle:L(@"復原", @"撤销", @"Undo", @"Hoàn tác", @"पूर्ववत करें") action:@selector(undoAll:) keyEquivalent:@"z"].target = app; [m addItem:NSMenuItem.separatorItem];
    [m addItemWithTitle:L(@"剪下", @"剪切", @"Cut", @"Cắt", @"काटें") action:@selector(cut:) keyEquivalent:@"x"]; [m addItemWithTitle:L(@"拷貝", @"拷贝", @"Copy", @"Sao chép", @"कॉपी करें") action:@selector(copy:) keyEquivalent:@"c"];
    [m addItemWithTitle:L(@"貼上", @"粘贴", @"Paste", @"Dán", @"पेस्ट करें") action:@selector(paste:) keyEquivalent:@"v"]; [m addItemWithTitle:L(@"全選", @"全选", @"Select All", @"Chọn tất cả", @"सभी चुनें") action:@selector(selectAll:) keyEquivalent:@"a"];
    m = sub(bar, L(@"視窗", @"窗口", @"Window", @"Cửa sổ", @"विंडो")); [m addItemWithTitle:L(@"縮到最小", @"最小化", @"Minimize", @"Thu nhỏ", @"छोटा करें") action:@selector(performMiniaturize:) keyEquivalent:@"m"]; [m addItemWithTitle:L(@"全螢幕", @"全屏幕", @"Enter Full Screen", @"Toàn màn hình", @"पूर्ण स्क्रीन") action:@selector(toggleFullScreen:) keyEquivalent:@"f"].keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
    NSApp.mainMenu = bar; [NSApp run];
  }
}
void bringFront(void) { dispatch_async(dispatch_get_main_queue(), ^{ [NSApp activateIgnoringOtherApps:YES]; [app.win makeKeyAndOrderFront:nil]; }); }
void showAlert(const char *msg) { [NSApplication sharedApplication]; NSAlert *a = [NSAlert new]; a.messageText = L(@"排課系統無法開啟", @"排课系统无法打开", @"Course Scheduler could not open", @"Không thể mở ứng dụng", @"ऐप नहीं खुल सका"); a.informativeText = @(msg); [a runModal]; }
