package main

func browserArgs(url, profile string) []string {
	return []string{"--app=" + url, "--user-data-dir=" + profile, "--window-size=1360,900", "--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-background-mode", "--disable-features=Translate,msEdgeTranslate"}
}
