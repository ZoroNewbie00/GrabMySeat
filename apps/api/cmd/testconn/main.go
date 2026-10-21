package main

import (
	"database/sql"
	"fmt"
	"log"

	_ "github.com/go-sql-driver/mysql"
)

func main() {
	dsn := "gms_admin:gms_dev_admin_change_me@tcp(127.0.0.1:3306)/grabmyseat?parseTime=true&loc=Asia%2FKolkata"
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		log.Fatalf("sql.Open: %v", err)
	}
	defer db.Close()

	if err := db.Ping(); err != nil {
		log.Fatalf("db.Ping: %v", err)
	}

	var version string
	if err := db.QueryRow("SELECT VERSION()").Scan(&version); err != nil {
		log.Fatalf("SELECT VERSION: %v", err)
	}

	fmt.Printf("Connected successfully to MySQL version: %s\n", version)
}
