// Package common defines the product data shared by homepage blocks.
package common

type Product struct {
	Slug                string
	Name                string
	Platform            string
	Region              string
	ImageURL            *string
	PriceCents          int64
	ReferencePriceCents *int64
}
