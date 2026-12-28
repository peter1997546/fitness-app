const entry = process.argv[1] || "";
if (entry.includes(`${"node_modules"}/expo/bin/cli`)) process.exit(1);
