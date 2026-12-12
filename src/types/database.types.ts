export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          ip_address: string | null;
          metadata: Json;
          resource_id: string | null;
          resource_type: string;
          user_agent: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          metadata?: Json;
          resource_id?: string | null;
          resource_type: string;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          metadata?: Json;
          resource_id?: string | null;
          resource_type?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      cms_branding_settings: {
        Row: {
          brand_domain: string;
          brand_name: string;
          brand_tagline: string;
          copyright_text: string;
          created_at: string;
          favicon_path: string;
          id: number;
          logo_cms_free_height_px: number | null;
          logo_cms_path: string;
          logo_cms_size: string;
          logo_footer_free_height_px: number | null;
          logo_footer_path: string;
          logo_footer_size: string;
          logo_header_free_height_px: number | null;
          logo_header_overlay_free_height_px: number | null;
          logo_header_overlay_path: string;
          logo_header_overlay_size: string;
          logo_header_path: string;
          logo_header_size: string;
          logo_mark_free_height_px: number | null;
          logo_mark_path: string;
          logo_mark_size: string;
          social_facebook_url: string;
          social_instagram_url: string;
          social_linkedin_url: string;
          social_twitter_url: string;
          social_youtube_url: string;
          support_address: string;
          support_email: string;
          support_phone: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          brand_domain?: string;
          brand_name?: string;
          brand_tagline?: string;
          copyright_text?: string;
          created_at?: string;
          favicon_path?: string;
          id?: number;
          logo_cms_free_height_px?: number | null;
          logo_cms_path?: string;
          logo_cms_size?: string;
          logo_footer_free_height_px?: number | null;
          logo_footer_path?: string;
          logo_footer_size?: string;
          logo_header_free_height_px?: number | null;
          logo_header_overlay_free_height_px?: number | null;
          logo_header_overlay_path?: string;
          logo_header_overlay_size?: string;
          logo_header_path?: string;
          logo_header_size?: string;
          logo_mark_free_height_px?: number | null;
          logo_mark_path?: string;
          logo_mark_size?: string;
          social_facebook_url?: string;
          social_instagram_url?: string;
          social_linkedin_url?: string;
          social_twitter_url?: string;
          social_youtube_url?: string;
          support_address?: string;
          support_email?: string;
          support_phone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          brand_domain?: string;
          brand_name?: string;
          brand_tagline?: string;
          copyright_text?: string;
          created_at?: string;
          favicon_path?: string;
          id?: number;
          logo_cms_free_height_px?: number | null;
          logo_cms_path?: string;
          logo_cms_size?: string;
          logo_footer_free_height_px?: number | null;
          logo_footer_path?: string;
          logo_footer_size?: string;
          logo_header_free_height_px?: number | null;
          logo_header_overlay_free_height_px?: number | null;
          logo_header_overlay_path?: string;
          logo_header_overlay_size?: string;
          logo_header_path?: string;
          logo_header_size?: string;
          logo_mark_free_height_px?: number | null;
          logo_mark_path?: string;
          logo_mark_size?: string;
          social_facebook_url?: string;
          social_instagram_url?: string;
          social_linkedin_url?: string;
          social_twitter_url?: string;
          social_youtube_url?: string;
          support_address?: string;
          support_email?: string;
          support_phone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_branding_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_destinations: {
        Row: {
          country_code: string;
          cover_media_asset_id: string | null;
          created_at: string;
          destination_type: string;
          id: string;
          is_active: boolean;
          name: string;
          parent_id: string | null;
          slug: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
        };
        Insert: {
          country_code?: string;
          cover_media_asset_id?: string | null;
          created_at?: string;
          destination_type?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          parent_id?: string | null;
          slug: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
        };
        Update: {
          country_code?: string;
          cover_media_asset_id?: string | null;
          created_at?: string;
          destination_type?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          parent_id?: string | null;
          slug?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      cms_currencies: {
        Row: {
          code: string;
          created_at: string;
          decimal_places: number;
          id: string;
          is_base: boolean;
          is_default: boolean;
          is_enabled: boolean;
          name: string;
          sort_order: number;
          symbol: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          decimal_places?: number;
          id?: string;
          is_base?: boolean;
          is_default?: boolean;
          is_enabled?: boolean;
          name: string;
          sort_order?: number;
          symbol: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          decimal_places?: number;
          id?: string;
          is_base?: boolean;
          is_default?: boolean;
          is_enabled?: boolean;
          name?: string;
          sort_order?: number;
          symbol?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      cms_exchange_rates: {
        Row: {
          base_currency: string;
          effective_at: string;
          id: string;
          rate: string;
          source: string;
          target_currency: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          base_currency?: string;
          effective_at?: string;
          id?: string;
          rate: string;
          source?: string;
          target_currency: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          base_currency?: string;
          effective_at?: string;
          id?: string;
          rate?: string;
          source?: string;
          target_currency?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_exchange_rates_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_languages: {
        Row: {
          code: string;
          created_at: string;
          direction: string;
          id: string;
          is_default: boolean;
          is_enabled: boolean;
          name: string;
          native_name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          direction?: string;
          id?: string;
          is_default?: boolean;
          is_enabled?: boolean;
          name: string;
          native_name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          direction?: string;
          id?: string;
          is_default?: boolean;
          is_enabled?: boolean;
          name?: string;
          native_name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      cms_page_template_keys: {
        Row: {
          key: string;
        };
        Insert: {
          key: string;
        };
        Update: {
          key?: string;
        };
        Relationships: [];
      };
      cms_pages: {
        Row: {
          context_type: string | null;
          created_at: string;
          draft_sections: Json;
          id: string;
          page_kind: string;
          published_at: string | null;
          published_sections: Json;
          slug: string;
          status: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          context_type?: string | null;
          created_at?: string;
          draft_sections?: Json;
          id?: string;
          page_kind: string;
          published_at?: string | null;
          published_sections?: Json;
          slug: string;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          context_type?: string | null;
          created_at?: string;
          draft_sections?: Json;
          id?: string;
          page_kind?: string;
          published_at?: string | null;
          published_sections?: Json;
          slug?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      cms_global_countries: {
        Row: {
          code_alpha2: string;
          code_alpha3: string | null;
          created_at: string;
          created_by: string | null;
          flag_asset: string | null;
          id: string;
          is_enabled: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          code_alpha2: string;
          code_alpha3?: string | null;
          created_at?: string;
          created_by?: string | null;
          flag_asset?: string | null;
          id?: string;
          is_enabled?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          code_alpha2?: string;
          code_alpha3?: string | null;
          created_at?: string;
          created_by?: string | null;
          flag_asset?: string | null;
          id?: string;
          is_enabled?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_tour_categories: {
        Row: {
          created_at: string;
          created_by: string | null;
          icon: string;
          id: string;
          is_enabled: boolean;
          name: string;
          slug: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_tour_types: {
        Row: {
          created_at: string;
          created_by: string | null;
          icon: string;
          id: string;
          is_enabled: boolean;
          name: string;
          slug: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_tour_themes: {
        Row: {
          created_at: string;
          created_by: string | null;
          icon: string;
          id: string;
          is_enabled: boolean;
          name: string;
          slug: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_service_features: {
        Row: {
          created_at: string;
          created_by: string | null;
          icon: string;
          id: string;
          is_enabled: boolean;
          kind: string;
          name: string;
          slug: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          kind: string;
          name: string;
          slug: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          icon?: string;
          id?: string;
          is_enabled?: boolean;
          kind?: string;
          name?: string;
          slug?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_cancellation_policies: {
        Row: {
          created_at: string;
          created_by: string | null;
          free_cancel_hours: number | null;
          id: string;
          is_enabled: boolean;
          is_refundable: boolean;
          name: string;
          slug: string;
          sort_order: number;
          summary: string;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          free_cancel_hours?: number | null;
          id?: string;
          is_enabled?: boolean;
          is_refundable?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          summary?: string;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          free_cancel_hours?: number | null;
          id?: string;
          is_enabled?: boolean;
          is_refundable?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          summary?: string;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_guide_languages: {
        Row: {
          code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          is_enabled: boolean;
          name: string;
          native_name: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          code: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_enabled?: boolean;
          name: string;
          native_name?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_enabled?: boolean;
          name?: string;
          native_name?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_pickup_locations: {
        Row: {
          address: string;
          created_at: string;
          created_by: string | null;
          destination_id: string | null;
          id: string;
          instructions: string;
          is_enabled: boolean;
          name: string;
          slug: string;
          sort_order: number;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          address?: string;
          created_at?: string;
          created_by?: string | null;
          destination_id?: string | null;
          id?: string;
          instructions?: string;
          is_enabled?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          address?: string;
          created_at?: string;
          created_by?: string | null;
          destination_id?: string | null;
          id?: string;
          instructions?: string;
          is_enabled?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      tours: {
        Row: {
          additional_info: string;
          cancellation_policy_id: string | null;
          category_id: string | null;
          created_at: string;
          created_by: string | null;
          destination_id: string | null;
          duration_unit: string;
          duration_value: number | null;
          full_description: string;
          highlights: Json;
          id: string;
          important_info: string;
          price_badge_text: string;
          price_tooltip: string;
          published_at: string | null;
          seo_description: string;
          seo_title: string;
          service_code: string | null;
          short_description: string;
          show_new_badge: boolean;
          show_price_badge: boolean;
          slug: string;
          status: string;
          title: string;
          tour_type_id: string | null;
          translations: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          additional_info?: string;
          cancellation_policy_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          destination_id?: string | null;
          duration_unit?: string;
          duration_value?: number | null;
          full_description?: string;
          highlights?: Json;
          id?: string;
          important_info?: string;
          published_at?: string | null;
          seo_description?: string;
          seo_title?: string;
          service_code?: string | null;
          short_description?: string;
          slug: string;
          status?: string;
          title: string;
          tour_type_id?: string | null;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          additional_info?: string;
          cancellation_policy_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          destination_id?: string | null;
          duration_unit?: string;
          duration_value?: number | null;
          full_description?: string;
          highlights?: Json;
          id?: string;
          important_info?: string;
          published_at?: string | null;
          seo_description?: string;
          seo_title?: string;
          service_code?: string | null;
          short_description?: string;
          slug?: string;
          status?: string;
          title?: string;
          tour_type_id?: string | null;
          translations?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      tour_itinerary_days: {
        Row: {
          activities: Json;
          created_at: string;
          day_number: number;
          description: string;
          id: string;
          sort_order: number;
          title: string;
          tour_id: string;
          translations: Json;
          updated_at: string;
        };
        Insert: {
          activities?: Json;
          created_at?: string;
          day_number: number;
          description?: string;
          id?: string;
          sort_order?: number;
          title: string;
          tour_id: string;
          translations?: Json;
          updated_at?: string;
        };
        Update: {
          activities?: Json;
          created_at?: string;
          day_number?: number;
          description?: string;
          id?: string;
          sort_order?: number;
          title?: string;
          tour_id?: string;
          translations?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      tour_media: {
        Row: {
          alt_text: string;
          created_at: string;
          id: string;
          is_primary: boolean;
          media_asset_id: string;
          sort_order: number;
          tour_id: string;
          translations: Json;
          updated_at: string;
        };
        Insert: {
          alt_text?: string;
          created_at?: string;
          id?: string;
          is_primary?: boolean;
          media_asset_id: string;
          sort_order?: number;
          tour_id: string;
          translations?: Json;
          updated_at?: string;
        };
        Update: {
          alt_text?: string;
          created_at?: string;
          id?: string;
          is_primary?: boolean;
          media_asset_id?: string;
          sort_order?: number;
          tour_id?: string;
          translations?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      tour_variant_groups: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tour_variant_group_members: {
        Row: {
          created_at: string;
          group_id: string;
          id: string;
          is_primary: boolean;
          legacy_variation_slug: string | null;
          pill_label: string;
          sort_order: number;
          tour_id: string;
          translations: Json;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          group_id: string;
          id?: string;
          is_primary?: boolean;
          legacy_variation_slug?: string | null;
          pill_label: string;
          sort_order?: number;
          tour_id: string;
          translations?: Json;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          group_id?: string;
          id?: string;
          is_primary?: boolean;
          legacy_variation_slug?: string | null;
          pill_label?: string;
          sort_order?: number;
          tour_id?: string;
          translations?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tour_variant_group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "tour_variant_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tour_variant_group_members_tour_id_fkey";
            columns: ["tour_id"];
            isOneToOne: true;
            referencedRelation: "tours";
            referencedColumns: ["id"];
          },
        ];
      };
      tour_variations: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          is_active: boolean;
          is_default: boolean;
          media_asset_id: string | null;
          name: string;
          slug: string;
          sort_order: number;
          tour_id: string;
          translations: Json;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          is_default?: boolean;
          media_asset_id?: string | null;
          name: string;
          slug: string;
          sort_order?: number;
          tour_id: string;
          translations?: Json;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          is_default?: boolean;
          media_asset_id?: string | null;
          name?: string;
          slug?: string;
          sort_order?: number;
          tour_id?: string;
          translations?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      tour_destinations: {
        Row: {
          destination_id: string;
          is_primary: boolean;
          sort_order: number;
          tour_id: string;
        };
        Insert: {
          destination_id: string;
          is_primary?: boolean;
          sort_order?: number;
          tour_id: string;
        };
        Update: {
          destination_id?: string;
          is_primary?: boolean;
          sort_order?: number;
          tour_id?: string;
        };
        Relationships: [];
      };
      tour_themes: {
        Row: {
          sort_order: number;
          theme_id: string;
          tour_id: string;
        };
        Insert: {
          sort_order?: number;
          theme_id: string;
          tour_id: string;
        };
        Update: {
          sort_order?: number;
          theme_id?: string;
          tour_id?: string;
        };
        Relationships: [];
      };
      tour_features: {
        Row: {
          feature_id: string;
          sort_order: number;
          tour_id: string;
        };
        Insert: {
          feature_id: string;
          sort_order?: number;
          tour_id: string;
        };
        Update: {
          feature_id?: string;
          sort_order?: number;
          tour_id?: string;
        };
        Relationships: [];
      };
      tour_guide_languages: {
        Row: {
          guide_language_id: string;
          sort_order: number;
          tour_id: string;
        };
        Insert: {
          guide_language_id: string;
          sort_order?: number;
          tour_id: string;
        };
        Update: {
          guide_language_id: string;
          sort_order?: number;
          tour_id?: string;
        };
        Relationships: [];
      };
      tour_pickup_locations: {
        Row: {
          pickup_location_id: string;
          sort_order: number;
          tour_id: string;
        };
        Insert: {
          pickup_location_id: string;
          sort_order?: number;
          tour_id: string;
        };
        Update: {
          pickup_location_id?: string;
          sort_order?: number;
          tour_id?: string;
        };
        Relationships: [];
      };
      cms_search_filter_settings: {
        Row: {
          draft_config: Json;
          draft_updated_at: string;
          draft_updated_by: string | null;
          draft_version: number;
          id: number;
          published_at: string | null;
          published_by: string | null;
          published_config: Json;
          updated_at: string;
        };
        Insert: {
          draft_config: Json;
          draft_updated_at?: string;
          draft_updated_by?: string | null;
          draft_version?: number;
          id?: number;
          published_at?: string | null;
          published_by?: string | null;
          published_config: Json;
          updated_at?: string;
        };
        Update: {
          draft_config?: Json;
          draft_updated_at?: string;
          draft_updated_by?: string | null;
          draft_version?: number;
          id?: number;
          published_at?: string | null;
          published_by?: string | null;
          published_config?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cms_search_filter_settings_draft_updated_by_fkey";
            columns: ["draft_updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cms_search_filter_settings_published_by_fkey";
            columns: ["published_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_typography_settings: {
        Row: {
          cms_config: Json;
          id: number;
          storefront_config: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          cms_config?: Json;
          id?: number;
          storefront_config?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          cms_config?: Json;
          id?: number;
          storefront_config?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_tour_manager_settings: {
        Row: {
          id: number;
          tour_card_reference_pax_tier: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: number;
          tour_card_reference_pax_tier?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: number;
          tour_card_reference_pax_tier?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_media_assets: {
        Row: {
          alt_text: string;
          bucket_name: string;
          category: string;
          content_id: string | null;
          content_slug: string | null;
          content_title: string | null;
          content_type: string | null;
          created_at: string;
          description: string;
          destination_id: string | null;
          destination_slug: string | null;
          file_size: number;
          height: number | null;
          id: string;
          is_primary: boolean;
          media_kind: string;
          media_role: string;
          mime_type: string;
          object_key: string;
          original_filename: string;
          sort_order: number;
          status: string;
          updated_at: string;
          uploaded_by: string | null;
          width: number | null;
        };
        Insert: {
          alt_text?: string;
          bucket_name?: string;
          category: string;
          content_id?: string | null;
          content_slug?: string | null;
          content_title?: string | null;
          content_type?: string | null;
          created_at?: string;
          description?: string;
          destination_id?: string | null;
          destination_slug?: string | null;
          file_size: number;
          height?: number | null;
          id?: string;
          is_primary?: boolean;
          media_kind?: string;
          media_role?: string;
          mime_type: string;
          object_key: string;
          original_filename: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          width?: number | null;
        };
        Update: {
          alt_text?: string;
          bucket_name?: string;
          category?: string;
          content_id?: string | null;
          content_slug?: string | null;
          content_title?: string | null;
          content_type?: string | null;
          created_at?: string;
          description?: string;
          destination_id?: string | null;
          destination_slug?: string | null;
          file_size?: number;
          height?: number | null;
          id?: string;
          is_primary?: boolean;
          media_kind?: string;
          media_role?: string;
          mime_type?: string;
          object_key?: string;
          original_filename?: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_media_assets_destination_id_fkey";
            columns: ["destination_id"];
            isOneToOne: false;
            referencedRelation: "cms_destinations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cms_media_assets_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_media_storage_settings: {
        Row: {
          allowed_mime_types: string[];
          created_at: string;
          id: number;
          last_connection_test_at: string | null;
          last_connection_test_message: string | null;
          last_connection_test_ok: boolean | null;
          last_upload_at: string | null;
          max_upload_bytes: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          allowed_mime_types?: string[];
          created_at?: string;
          id?: number;
          last_connection_test_at?: string | null;
          last_connection_test_message?: string | null;
          last_connection_test_ok?: boolean | null;
          last_upload_at?: string | null;
          max_upload_bytes?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          allowed_mime_types?: string[];
          created_at?: string;
          id?: number;
          last_connection_test_at?: string | null;
          last_connection_test_message?: string | null;
          last_connection_test_ok?: boolean | null;
          last_upload_at?: string | null;
          max_upload_bytes?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_media_storage_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_email_templates: {
        Row: {
          category:
            | "otp_security"
            | "booking_payment"
            | "visa_documents"
            | "trip_concierge"
            | "post_trip"
            | "marketing"
            | "internal_ops";
          created_at: string;
          html_body: string;
          id: string;
          is_active: boolean;
          name: string;
          subject: string;
          template_key: string;
          text_body: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category:
            | "otp_security"
            | "booking_payment"
            | "visa_documents"
            | "trip_concierge"
            | "post_trip"
            | "marketing"
            | "internal_ops";
          created_at?: string;
          html_body: string;
          id?: string;
          is_active?: boolean;
          name: string;
          subject: string;
          template_key: string;
          text_body?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category?:
            | "otp_security"
            | "booking_payment"
            | "visa_documents"
            | "trip_concierge"
            | "post_trip"
            | "marketing"
            | "internal_ops";
          created_at?: string;
          html_body?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          subject?: string;
          template_key?: string;
          text_body?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_email_templates_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_smtp_settings: {
        Row: {
          category_routing: Json;
          created_at: string;
          default_provider: "resend" | "postmark";
          fallback_enabled: boolean;
          id: number;
          postmark_enabled: boolean;
          postmark_from_email: string;
          postmark_from_name: string;
          postmark_last_test_at: string | null;
          postmark_last_test_message: string | null;
          postmark_last_test_ok: boolean | null;
          postmark_message_stream: string;
          postmark_reply_to: string;
          postmark_server_token: string;
          resend_api_key: string;
          resend_enabled: boolean;
          resend_from_email: string;
          resend_from_name: string;
          resend_last_test_at: string | null;
          resend_last_test_message: string | null;
          resend_last_test_ok: boolean | null;
          resend_reply_to: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category_routing?: Json;
          created_at?: string;
          default_provider?: "resend" | "postmark";
          fallback_enabled?: boolean;
          id?: number;
          postmark_enabled?: boolean;
          postmark_from_email?: string;
          postmark_from_name?: string;
          postmark_last_test_at?: string | null;
          postmark_last_test_message?: string | null;
          postmark_last_test_ok?: boolean | null;
          postmark_message_stream?: string;
          postmark_reply_to?: string;
          postmark_server_token?: string;
          resend_api_key?: string;
          resend_enabled?: boolean;
          resend_from_email?: string;
          resend_from_name?: string;
          resend_last_test_at?: string | null;
          resend_last_test_message?: string | null;
          resend_last_test_ok?: boolean | null;
          resend_reply_to?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category_routing?: Json;
          created_at?: string;
          default_provider?: "resend" | "postmark";
          fallback_enabled?: boolean;
          id?: number;
          postmark_enabled?: boolean;
          postmark_from_email?: string;
          postmark_from_name?: string;
          postmark_last_test_at?: string | null;
          postmark_last_test_message?: string | null;
          postmark_last_test_ok?: boolean | null;
          postmark_message_stream?: string;
          postmark_reply_to?: string;
          postmark_server_token?: string;
          resend_api_key?: string;
          resend_enabled?: boolean;
          resend_from_email?: string;
          resend_from_name?: string;
          resend_last_test_at?: string | null;
          resend_last_test_message?: string | null;
          resend_last_test_ok?: boolean | null;
          resend_reply_to?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_smtp_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permissions: {
        Row: {
          code: string;
          created_at: string;
          description: string;
          id: string;
          module: string;
          name: string;
          portal: "cms" | "tms";
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string;
          id?: string;
          module: string;
          name: string;
          portal?: "cms" | "tms";
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string;
          id?: string;
          module?: string;
          name?: string;
          portal?: "cms" | "tms";
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          account_type: "staff" | "agent" | "customer";
          avatar_url: string | null;
          company_name: string;
          created_at: string;
          email: string;
          full_name: string;
          id: string;
          last_login_at: string | null;
          mfa_bypass: boolean;
          mfa_enabled: boolean;
          phone_country_code: string;
          phone_number: string;
          status: "invited" | "active" | "suspended" | "deactivated";
          updated_at: string;
        };
        Insert: {
          account_type?: "staff" | "agent" | "customer";
          avatar_url?: string | null;
          company_name?: string;
          created_at?: string;
          email: string;
          full_name?: string;
          id: string;
          last_login_at?: string | null;
          mfa_bypass?: boolean;
          mfa_enabled?: boolean;
          phone_country_code?: string;
          phone_number?: string;
          status?: "invited" | "active" | "suspended" | "deactivated";
          updated_at?: string;
        };
        Update: {
          account_type?: "staff" | "agent" | "customer";
          avatar_url?: string | null;
          company_name?: string;
          created_at?: string;
          email?: string;
          full_name?: string;
          id?: string;
          last_login_at?: string | null;
          mfa_bypass?: boolean;
          mfa_enabled?: boolean;
          phone_country_code?: string;
          phone_number?: string;
          status?: "invited" | "active" | "suspended" | "deactivated";
          updated_at?: string;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          created_at: string;
          granted_by: string | null;
          permission_id: string;
          role_id: string;
        };
        Insert: {
          created_at?: string;
          granted_by?: string | null;
          permission_id: string;
          role_id: string;
        };
        Update: {
          created_at?: string;
          granted_by?: string | null;
          permission_id?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_permission_id_fkey";
            columns: ["permission_id"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          is_active: boolean;
          is_system: boolean;
          name: string;
          portal: "cms" | "tms";
          scope: "staff" | "agent" | "system";
          slug: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          is_system?: boolean;
          name: string;
          portal?: "cms" | "tms";
          scope?: "staff" | "agent" | "system";
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          is_system?: boolean;
          name?: string;
          portal?: "cms" | "tms";
          scope?: "staff" | "agent" | "system";
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_mfa_sessions: {
        Row: {
          created_at: string;
          expires_at: string;
          method: string;
          revoked_at: string | null;
          session_id: string;
          updated_at: string;
          user_id: string;
          verified_at: string;
        };
        Insert: {
          created_at?: string;
          expires_at: string;
          method: string;
          revoked_at?: string | null;
          session_id: string;
          updated_at?: string;
          user_id: string;
          verified_at?: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          method?: string;
          revoked_at?: string | null;
          session_id?: string;
          updated_at?: string;
          user_id?: string;
          verified_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          role_id: string;
          user_id: string;
        };
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          role_id: string;
          user_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          role_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      engine_global_defaults: {
        Row: {
          availability_defaults: Json;
          base_currency: string;
          booking_defaults: Json;
          created_at: string;
          created_by: string | null;
          default_cancellation_policy_id: string | null;
          default_confirmation_mode: string;
          default_cutoff_hours: number;
          default_hold_minutes: number;
          default_is_refundable: boolean;
          default_tax_rate_bps: number;
          default_timezone: string;
          default_tour_pricing_levels: number;
          id: string;
          pricing_defaults: Json;
          scope: string;
          tax_inclusive: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          availability_defaults?: Json;
          base_currency?: string;
          booking_defaults?: Json;
          created_at?: string;
          created_by?: string | null;
          default_cancellation_policy_id?: string | null;
          default_confirmation_mode?: string;
          default_cutoff_hours?: number;
          default_hold_minutes?: number;
          default_is_refundable?: boolean;
          default_tax_rate_bps?: number;
          default_timezone?: string;
          default_tour_pricing_levels?: number;
          id?: string;
          pricing_defaults?: Json;
          scope: string;
          tax_inclusive?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          availability_defaults?: Json;
          base_currency?: string;
          booking_defaults?: Json;
          created_at?: string;
          created_by?: string | null;
          default_cancellation_policy_id?: string | null;
          default_confirmation_mode?: string;
          default_cutoff_hours?: number;
          default_hold_minutes?: number;
          default_is_refundable?: boolean;
          default_tax_rate_bps?: number;
          default_timezone?: string;
          default_tour_pricing_levels?: number;
          id?: string;
          pricing_defaults?: Json;
          scope?: string;
          tax_inclusive?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      service_pricing_configs: {
        Row: {
          cancellation_policy_id: string | null;
          created_at: string;
          created_by: string | null;
          currency_code: string | null;
          id: string;
          is_active: boolean;
          is_refundable: boolean | null;
          override_settings: Json;
          service_id: string;
          service_type: string;
          tax_inclusive: boolean | null;
          tax_rate_bps: number | null;
          tour_id: string | null;
          tour_pricing_level_count: number | null;
          updated_at: string;
          updated_by: string | null;
          use_global_cancellation_policy: boolean;
          use_global_defaults: boolean;
          version: number;
        };
        Insert: {
          cancellation_policy_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string | null;
          id?: string;
          is_active?: boolean;
          is_refundable?: boolean | null;
          override_settings?: Json;
          service_id: string;
          service_type: string;
          tax_inclusive?: boolean | null;
          tax_rate_bps?: number | null;
          tour_id?: string | null;
          tour_pricing_level_count?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          use_global_cancellation_policy?: boolean;
          use_global_defaults?: boolean;
          version?: number;
        };
        Update: {
          cancellation_policy_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string | null;
          id?: string;
          is_active?: boolean;
          is_refundable?: boolean | null;
          override_settings?: Json;
          service_id?: string;
          service_type?: string;
          tax_inclusive?: boolean | null;
          tax_rate_bps?: number | null;
          tour_id?: string | null;
          tour_pricing_level_count?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          use_global_cancellation_policy?: boolean;
          use_global_defaults?: boolean;
          version?: number;
        };
        Relationships: [];
      };
      tour_pricing_levels: {
        Row: {
          adult_price_minor: number;
          child_price_minor: number;
          created_at: string;
          created_by: string | null;
          id: string;
          infant_price_minor: number;
          net_adult_cost_minor: number | null;
          net_child_cost_minor: number | null;
          pax_index: number;
          pricing_rule_id: string;
          tour_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          adult_price_minor: number;
          child_price_minor: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          infant_price_minor?: number;
          net_adult_cost_minor?: number | null;
          net_child_cost_minor?: number | null;
          pax_index: number;
          pricing_rule_id: string;
          tour_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          adult_price_minor?: number;
          child_price_minor?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          infant_price_minor?: number;
          net_adult_cost_minor?: number | null;
          net_child_cost_minor?: number | null;
          pax_index?: number;
          pricing_rule_id?: string;
          tour_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cancellation_policy_windows: {
        Row: {
          charge_fixed_minor: number | null;
          charge_percentage_bps: number | null;
          charge_type: string;
          created_at: string;
          created_by: string | null;
          currency_code: string | null;
          default_scope: string | null;
          description: string;
          hours_before_start: number;
          id: string;
          is_active: boolean;
          owner_type: string;
          pricing_config_id: string | null;
          sort_order: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          charge_fixed_minor?: number | null;
          charge_percentage_bps?: number | null;
          charge_type: string;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string | null;
          default_scope?: string | null;
          description?: string;
          hours_before_start: number;
          id?: string;
          is_active?: boolean;
          owner_type: string;
          pricing_config_id?: string | null;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          charge_fixed_minor?: number | null;
          charge_percentage_bps?: number | null;
          charge_type?: string;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string | null;
          default_scope?: string | null;
          description?: string;
          hours_before_start?: number;
          id?: string;
          is_active?: boolean;
          owner_type?: string;
          pricing_config_id?: string | null;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      tour_pricing_rules: {
        Row: {
          adult_price_minor: number;
          child_price_minor: number;
          created_at: string;
          created_by: string | null;
          days_of_week: number[] | null;
          group_price_minor: number | null;
          id: string;
          infant_price_minor: number;
          is_active: boolean;
          max_pax: number | null;
          metadata: Json;
          min_pax: number;
          net_adult_cost_minor: number | null;
          net_child_cost_minor: number | null;
          pricing_config_id: string;
          pricing_model: string;
          priority: number;
          rule_name: string;
          tour_id: string;
          updated_at: string;
          updated_by: string | null;
          valid_from: string | null;
          valid_to: string | null;
        };
        Insert: {
          adult_price_minor?: number;
          child_price_minor?: number;
          created_at?: string;
          created_by?: string | null;
          days_of_week?: number[] | null;
          group_price_minor?: number | null;
          id?: string;
          infant_price_minor?: number;
          is_active?: boolean;
          max_pax?: number | null;
          metadata?: Json;
          min_pax?: number;
          net_adult_cost_minor?: number | null;
          net_child_cost_minor?: number | null;
          pricing_config_id: string;
          pricing_model?: string;
          priority?: number;
          rule_name?: string;
          tour_id: string;
          updated_at?: string;
          updated_by?: string | null;
          valid_from?: string | null;
          valid_to?: string | null;
        };
        Update: {
          adult_price_minor?: number;
          child_price_minor?: number;
          created_at?: string;
          created_by?: string | null;
          days_of_week?: number[] | null;
          group_price_minor?: number | null;
          id?: string;
          infant_price_minor?: number;
          is_active?: boolean;
          max_pax?: number | null;
          metadata?: Json;
          min_pax?: number;
          net_adult_cost_minor?: number | null;
          net_child_cost_minor?: number | null;
          pricing_config_id?: string;
          pricing_model?: string;
          priority?: number;
          rule_name?: string;
          tour_id?: string;
          updated_at?: string;
          updated_by?: string | null;
          valid_from?: string | null;
          valid_to?: string | null;
        };
        Relationships: [];
      };
      service_availability_configs: {
        Row: {
          availability_mode: string;
          created_at: string;
          created_by: string | null;
          custom_settings: Json;
          cutoff_hours: number | null;
          default_capacity: number | null;
          id: string;
          is_active: boolean;
          max_advance_days: number;
          min_advance_days: number;
          operating_days: number[];
          service_id: string;
          service_type: string;
          timezone: string | null;
          tour_id: string | null;
          updated_at: string;
          updated_by: string | null;
          use_global_defaults: boolean;
        };
        Insert: {
          availability_mode?: string;
          created_at?: string;
          created_by?: string | null;
          custom_settings?: Json;
          cutoff_hours?: number | null;
          default_capacity?: number | null;
          id?: string;
          is_active?: boolean;
          max_advance_days?: number;
          min_advance_days?: number;
          operating_days?: number[];
          service_id: string;
          service_type: string;
          timezone?: string | null;
          tour_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          use_global_defaults?: boolean;
        };
        Update: {
          availability_mode?: string;
          created_at?: string;
          created_by?: string | null;
          custom_settings?: Json;
          cutoff_hours?: number | null;
          default_capacity?: number | null;
          id?: string;
          is_active?: boolean;
          max_advance_days?: number;
          min_advance_days?: number;
          operating_days?: number[];
          service_id?: string;
          service_type?: string;
          timezone?: string | null;
          tour_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          use_global_defaults?: boolean;
        };
        Relationships: [];
      };
      service_availability_rules: {
        Row: {
          availability_config_id: string;
          capacity_override: number | null;
          created_at: string;
          created_by: string | null;
          cutoff_hours_override: number | null;
          days_of_week: number[] | null;
          end_date: string;
          id: string;
          is_active: boolean;
          metadata: Json;
          priority: number;
          reason: string;
          rule_type: string;
          start_date: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          availability_config_id: string;
          capacity_override?: number | null;
          created_at?: string;
          created_by?: string | null;
          cutoff_hours_override?: number | null;
          days_of_week?: number[] | null;
          end_date: string;
          id?: string;
          is_active?: boolean;
          metadata?: Json;
          priority?: number;
          reason?: string;
          rule_type: string;
          start_date: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          availability_config_id?: string;
          capacity_override?: number | null;
          created_at?: string;
          created_by?: string | null;
          cutoff_hours_override?: number | null;
          days_of_week?: number[] | null;
          end_date?: string;
          id?: string;
          is_active?: boolean;
          metadata?: Json;
          priority?: number;
          reason?: string;
          rule_type?: string;
          start_date?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      bookings: {
        Row: {
          agent_user_id: string | null;
          amount_paid_minor: number;
          booking_reference: string;
          booking_status: string;
          cancellation_reason: string;
          cancelled_at: string | null;
          channel: string;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          customer_user_id: string | null;
          discount_minor: number;
          exchange_rate_snapshot: Json | null;
          hold_expires_at: string | null;
          id: string;
          idempotency_key: string | null;
          lead_guest_email: string;
          lead_guest_name: string;
          lead_guest_nationality: string | null;
          lead_guest_phone: string;
          metadata: Json;
          payment_status: string;
          special_requests: string;
          subtotal_minor: number;
          tax_minor: number;
          total_minor: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          agent_user_id?: string | null;
          amount_paid_minor?: number;
          booking_reference?: string;
          booking_status?: string;
          cancellation_reason?: string;
          cancelled_at?: string | null;
          channel?: string;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          customer_user_id?: string | null;
          discount_minor?: number;
          exchange_rate_snapshot?: Json | null;
          hold_expires_at?: string | null;
          id?: string;
          idempotency_key?: string | null;
          lead_guest_email: string;
          lead_guest_name: string;
          lead_guest_nationality?: string | null;
          lead_guest_phone?: string;
          metadata?: Json;
          payment_status?: string;
          special_requests?: string;
          subtotal_minor?: number;
          tax_minor?: number;
          total_minor?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          agent_user_id?: string | null;
          amount_paid_minor?: number;
          booking_reference?: string;
          booking_status?: string;
          cancellation_reason?: string;
          cancelled_at?: string | null;
          channel?: string;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          customer_user_id?: string | null;
          discount_minor?: number;
          exchange_rate_snapshot?: Json | null;
          hold_expires_at?: string | null;
          id?: string;
          idempotency_key?: string | null;
          lead_guest_email?: string;
          lead_guest_name?: string;
          lead_guest_nationality?: string | null;
          lead_guest_phone?: string;
          metadata?: Json;
          payment_status?: string;
          special_requests?: string;
          subtotal_minor?: number;
          tax_minor?: number;
          total_minor?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      booking_items: {
        Row: {
          adults: number;
          booking_id: string;
          children: number;
          created_at: string;
          currency_code: string;
          discount_minor: number;
          id: string;
          infants: number;
          item_status: string;
          quantity: number;
          service_date: string;
          service_details_snapshot: Json;
          service_end_date: string | null;
          service_id: string;
          service_slug_snapshot: string;
          service_start_at: string | null;
          service_title_snapshot: string;
          service_type: string;
          subtotal_minor: number;
          tax_minor: number;
          total_minor: number;
          tour_id: string | null;
          unit_price_minor: number;
          updated_at: string;
        };
        Insert: {
          adults?: number;
          booking_id: string;
          children?: number;
          created_at?: string;
          currency_code?: string;
          discount_minor?: number;
          id?: string;
          infants?: number;
          item_status?: string;
          quantity?: number;
          service_date: string;
          service_details_snapshot?: Json;
          service_end_date?: string | null;
          service_id: string;
          service_slug_snapshot?: string;
          service_title_snapshot: string;
          service_type: string;
          subtotal_minor?: number;
          tax_minor?: number;
          total_minor?: number;
          tour_id?: string | null;
          unit_price_minor?: number;
          updated_at?: string;
        };
        Update: {
          adults?: number;
          booking_id?: string;
          children?: number;
          created_at?: string;
          currency_code?: string;
          discount_minor?: number;
          id?: string;
          infants?: number;
          item_status?: string;
          quantity?: number;
          service_date?: string;
          service_details_snapshot?: Json;
          service_end_date?: string | null;
          service_id?: string;
          service_slug_snapshot?: string;
          service_title_snapshot?: string;
          service_type?: string;
          subtotal_minor?: number;
          tax_minor?: number;
          total_minor?: number;
          tour_id?: string | null;
          unit_price_minor?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      booking_snapshots: {
        Row: {
          booking_id: string;
          booking_item_id: string | null;
          cancellation_policy_id: string | null;
          captured_at: string;
          captured_by: string | null;
          currency_code: string;
          id: string;
          payload: Json;
          pricing_config_id: string | null;
          schema_version: number;
          snapshot_type: string;
        };
        Insert: {
          booking_id: string;
          booking_item_id?: string | null;
          cancellation_policy_id?: string | null;
          captured_at?: string;
          captured_by?: string | null;
          currency_code?: string;
          id?: string;
          payload: Json;
          pricing_config_id?: string | null;
          schema_version?: number;
          snapshot_type: string;
        };
        Update: {
          booking_id?: string;
          booking_item_id?: string | null;
          cancellation_policy_id?: string | null;
          captured_at?: string;
          captured_by?: string | null;
          currency_code?: string;
          id?: string;
          payload?: Json;
          pricing_config_id?: string | null;
          schema_version?: number;
          snapshot_type?: string;
        };
        Relationships: [];
      };
      booking_status_history: {
        Row: {
          actor_email: string | null;
          actor_user_id: string | null;
          booking_id: string;
          change_type: string;
          created_at: string;
          id: string;
          metadata: Json;
          new_booking_status: string | null;
          new_payment_status: string | null;
          previous_booking_status: string | null;
          previous_payment_status: string | null;
          reason: string;
        };
        Insert: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          booking_id: string;
          change_type: string;
          created_at?: string;
          id?: string;
          metadata?: Json;
          new_booking_status?: string | null;
          new_payment_status?: string | null;
          previous_booking_status?: string | null;
          previous_payment_status?: string | null;
          reason?: string;
        };
        Update: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          booking_id?: string;
          change_type?: string;
          created_at?: string;
          id?: string;
          metadata?: Json;
          new_booking_status?: string | null;
          new_payment_status?: string | null;
          previous_booking_status?: string | null;
          previous_payment_status?: string | null;
          reason?: string;
        };
        Relationships: [];
      };
      bulk_price_submissions: {
        Row: {
          affected_service_count: number;
          changed_item_count: number;
          created_at: string;
          created_by: string;
          created_by_email: string;
          id: string;
          notes: string;
          rejection_reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewed_by_email: string | null;
          service_type: string;
          status: string;
          submission_code: string;
          submitted_at: string | null;
          submitted_by: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          affected_service_count?: number;
          changed_item_count?: number;
          created_at?: string;
          created_by: string;
          created_by_email?: string;
          id?: string;
          notes?: string;
          rejection_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_by_email?: string | null;
          service_type?: string;
          status?: string;
          submission_code?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          title?: string;
          updated_at?: string;
        };
        Update: {
          affected_service_count?: number;
          changed_item_count?: number;
          created_at?: string;
          created_by?: string;
          created_by_email?: string;
          id?: string;
          notes?: string;
          rejection_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_by_email?: string | null;
          service_type?: string;
          status?: string;
          submission_code?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bulk_price_submission_items: {
        Row: {
          created_at: string;
          currency_code: string;
          id: string;
          original_adult_price_minor: number | null;
          original_child_price_minor: number | null;
          original_config_version: number;
          original_level_updated_at: string | null;
          pax_index: number;
          pricing_config_id: string;
          pricing_rule_id: string;
          proposed_adult_price_minor: number;
          proposed_child_price_minor: number;
          service_id: string;
          service_title_snapshot: string;
          service_type: string;
          submission_id: string;
          tour_id: string | null;
        };
        Insert: {
          created_at?: string;
          currency_code?: string;
          id?: string;
          original_adult_price_minor?: number | null;
          original_child_price_minor?: number | null;
          original_config_version: number;
          original_level_updated_at?: string | null;
          pax_index: number;
          pricing_config_id: string;
          pricing_rule_id: string;
          proposed_adult_price_minor: number;
          proposed_child_price_minor: number;
          service_id: string;
          service_title_snapshot: string;
          service_type?: string;
          submission_id: string;
          tour_id?: string | null;
        };
        Update: {
          created_at?: string;
          currency_code?: string;
          id?: string;
          original_adult_price_minor?: number | null;
          original_child_price_minor?: number | null;
          original_config_version?: number;
          original_level_updated_at?: string | null;
          pax_index?: number;
          pricing_config_id?: string;
          pricing_rule_id?: string;
          proposed_adult_price_minor?: number;
          proposed_child_price_minor?: number;
          service_id?: string;
          service_title_snapshot?: string;
          service_type?: string;
          submission_id?: string;
          tour_id?: string | null;
        };
        Relationships: [];
      };
      bulk_price_submission_code_items: {
        Row: {
          created_at: string;
          id: string;
          original_service_code: string | null;
          original_tour_updated_at: string | null;
          proposed_service_code: string;
          service_id: string;
          service_title_snapshot: string;
          service_type: string;
          submission_id: string;
          tour_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          original_service_code?: string | null;
          original_tour_updated_at?: string | null;
          proposed_service_code: string;
          service_id: string;
          service_title_snapshot: string;
          service_type?: string;
          submission_id: string;
          tour_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          original_service_code?: string | null;
          original_tour_updated_at?: string | null;
          proposed_service_code?: string;
          service_id?: string;
          service_title_snapshot?: string;
          service_type?: string;
          submission_id?: string;
          tour_id?: string | null;
        };
        Relationships: [];
      };
      bulk_price_submission_history: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          metadata: Json;
          new_status: string;
          previous_status: string | null;
          reason: string;
          submission_id: string;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          metadata?: Json;
          new_status: string;
          previous_status?: string | null;
          reason?: string;
          submission_id: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          metadata?: Json;
          new_status?: string;
          previous_status?: string | null;
          reason?: string;
          submission_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_create_portal_role: {
        Args: {
          p_description: string;
          p_name: string;
          p_permission_ids: string[];
          p_portal: string;
          p_scope: string;
          p_slug: string;
        };
        Returns: string;
      };
      admin_create_cms_page: {
        Args: {
          p_context_type: string | null;
          p_initial_sections?: Json;
          p_page_kind: string;
          p_slug: string;
          p_title: string;
        };
        Returns: Json;
      };
      admin_get_cms_page_editor: {
        Args: {
          p_slug: string;
        };
        Returns: Json;
      };
      admin_list_cms_pages: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_cms_languages: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_cms_currencies: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_cms_exchange_rates: {
        Args: {
          p_limit?: number;
          p_target_currency?: string | null;
        };
        Returns: Json;
      };
      admin_set_default_language: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      admin_set_default_currency: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      admin_upsert_cms_language: {
        Args: {
          p_code: string;
          p_direction: string;
          p_id: string | null;
          p_is_enabled: boolean;
          p_make_default?: boolean;
          p_name: string;
          p_native_name: string;
          p_new_default_code?: string | null;
          p_sort_order: number;
        };
        Returns: Json;
      };
      admin_upsert_cms_currency: {
        Args: {
          p_code: string;
          p_decimal_places: number;
          p_id: string | null;
          p_is_enabled: boolean;
          p_make_default?: boolean;
          p_name: string;
          p_new_default_code?: string | null;
          p_sort_order: number;
          p_symbol: string;
        };
        Returns: Json;
      };
      admin_set_exchange_rate: {
        Args: {
          p_effective_at?: string | null;
          p_rate: string;
          p_source?: string;
          p_target_currency: string;
        };
        Returns: Json;
      };
      admin_publish_cms_page: {
        Args: {
          p_slug: string;
        };
        Returns: Json;
      };
      admin_get_cms_search_filter_settings: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_publish_cms_search_filter_settings: {
        Args: {
          p_expected_draft_version: number;
        };
        Returns: Json;
      };
      admin_save_cms_search_filter_draft: {
        Args: {
          p_config: Json;
          p_expected_draft_version: number;
        };
        Returns: Json;
      };
      admin_update_cms_typography_settings: {
        Args: {
          p_cms_config: Json;
          p_storefront_config: Json;
        };
        Returns: Json;
      };
      admin_reset_cms_typography_settings: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_get_cms_tour_manager_settings: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_upsert_cms_tour_manager_settings: {
        Args: {
          p_tour_card_reference_pax_tier: number;
        };
        Returns: Json;
      };
      storefront_list_tour_card_reference_prices: {
        Args: {
          p_tour_ids: string[];
          p_service_date?: string;
        };
        Returns: Json;
      };
      cms_validate_search_filter_config: {
        Args: {
          p_config: Json;
        };
        Returns: Json;
      };
      public_get_published_search_filter_settings: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      public_list_enabled_global_countries: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_cms_global_countries: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_upsert_cms_global_country: {
        Args: {
          p_code_alpha2: string;
          p_code_alpha3: string | null;
          p_flag_asset: string | null;
          p_id: string | null;
          p_is_enabled: boolean;
          p_name: string;
          p_sort_order: number;
        };
        Returns: Json;
      };
      admin_set_cms_global_country_enabled: {
        Args: {
          p_id: string;
          p_is_enabled: boolean;
        };
        Returns: Json;
      };
      admin_reorder_cms_global_countries: {
        Args: {
          p_ordered_ids: string[];
        };
        Returns: Json;
      };
      admin_list_cms_tour_master_data: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_upsert_cms_tour_taxonomy: {
        Args: {
          p_entity: string;
          p_icon: string;
          p_id: string | null;
          p_is_enabled: boolean;
          p_name: string;
          p_slug: string;
          p_sort_order: number;
          p_translations: Json;
        };
        Returns: Json;
      };
      admin_upsert_cms_service_feature: {
        Args: {
          p_icon: string;
          p_id: string | null;
          p_is_enabled: boolean;
          p_kind: string;
          p_name: string;
          p_slug: string;
          p_sort_order: number;
          p_translations: Json;
        };
        Returns: Json;
      };
      admin_upsert_cms_cancellation_policy: {
        Args: {
          p_free_cancel_hours: number | null;
          p_id: string | null;
          p_is_enabled: boolean;
          p_is_refundable: boolean;
          p_name: string;
          p_slug: string;
          p_sort_order: number;
          p_summary: string;
          p_translations: Json;
        };
        Returns: Json;
      };
      admin_upsert_cms_guide_language: {
        Args: {
          p_code: string;
          p_id: string | null;
          p_is_enabled: boolean;
          p_name: string;
          p_native_name: string;
          p_sort_order: number;
          p_translations: Json;
        };
        Returns: Json;
      };
      admin_upsert_cms_pickup_location: {
        Args: {
          p_address: string;
          p_destination_id: string | null;
          p_id: string | null;
          p_instructions: string;
          p_is_enabled: boolean;
          p_name: string;
          p_slug: string;
          p_sort_order: number;
          p_translations: Json;
        };
        Returns: Json;
      };
      admin_set_cms_tour_master_enabled: {
        Args: {
          p_entity: string;
          p_id: string;
          p_is_enabled: boolean;
        };
        Returns: Json;
      };
      admin_delete_cms_tour_master: {
        Args: {
          p_entity: string;
          p_id: string;
        };
        Returns: Json;
      };
      admin_reorder_cms_tour_master: {
        Args: {
          p_entity: string;
          p_ordered_ids: string[];
        };
        Returns: Json;
      };
      admin_list_cms_tours: {
        Args: {
          p_search?: string | null;
          p_status?: string | null;
        };
        Returns: Json;
      };
      admin_get_cms_tour: {
        Args: {
          p_id: string;
        };
        Returns: Json;
      };
      admin_save_cms_tour: {
        Args: {
          p_payload: Json;
        };
        Returns: Json;
      };
      admin_set_cms_tour_status: {
        Args: {
          p_id: string;
          p_status: string;
        };
        Returns: Json;
      };
      admin_list_cms_tours_for_variant_picker: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_save_tour_variant_group: {
        Args: {
          p_payload: Json;
        };
        Returns: Json;
      };
      admin_remove_tour_from_variant_group: {
        Args: {
          p_tour_id: string;
        };
        Returns: Json;
      };
      admin_save_cms_page_draft: {
        Args: {
          p_sections: Json;
          p_slug: string;
        };
        Returns: Json;
      };
      admin_update_cms_branding: {
        Args: {
          p_brand_domain: string;
          p_brand_name: string;
          p_brand_tagline: string;
          p_copyright_text: string;
          p_favicon_path: string;
          p_logo_cms_free_height_px: number | null;
          p_logo_cms_path: string;
          p_logo_cms_size: string;
          p_logo_footer_free_height_px: number | null;
          p_logo_footer_path: string;
          p_logo_footer_size: string;
          p_logo_header_free_height_px: number | null;
          p_logo_header_overlay_free_height_px: number | null;
          p_logo_header_overlay_path: string;
          p_logo_header_overlay_size: string;
          p_logo_header_path: string;
          p_logo_header_size: string;
          p_logo_mark_free_height_px: number | null;
          p_logo_mark_path: string;
          p_logo_mark_size: string;
          p_social_facebook_url: string;
          p_social_instagram_url: string;
          p_social_linkedin_url: string;
          p_social_twitter_url: string;
          p_social_youtube_url: string;
          p_support_address: string;
          p_support_email: string;
          p_support_phone: string;
        };
        Returns: Json;
      };
      admin_update_cms_media_storage_settings: {
        Args: {
          p_allowed_mime_types: string[];
          p_max_upload_bytes: number;
        };
        Returns: Json;
      };
      admin_update_cms_smtp_provider: {
        Args: {
          p_api_key: string | null;
          p_enabled: boolean;
          p_from_email: string;
          p_from_name: string;
          p_message_stream: string;
          p_provider: string;
          p_reply_to: string;
        };
        Returns: Json;
      };
      admin_set_cms_smtp_default_provider: {
        Args: {
          p_apply_to_all?: boolean;
          p_provider: string;
        };
        Returns: Json;
      };
      admin_assign_all_cms_smtp_categories: {
        Args: {
          p_provider: string;
        };
        Returns: Json;
      };
      admin_update_cms_smtp_category_routing: {
        Args: {
          p_fallback_enabled: boolean;
          p_routing: Json;
        };
        Returns: Json;
      };
      admin_upsert_cms_email_template: {
        Args: {
          p_category: string;
          p_html_body: string;
          p_is_active: boolean;
          p_name: string;
          p_subject: string;
          p_template_key: string;
          p_text_body: string;
        };
        Returns: Json;
      };
      admin_reset_cms_email_template: {
        Args: {
          p_category: string;
          p_template_key: string;
        };
        Returns: Json;
      };
      admin_record_cms_media_connection_test: {
        Args: {
          p_actor_id: string;
          p_classification: string;
        };
        Returns: Json;
      };
      admin_record_cms_smtp_connection_test: {
        Args: {
          p_message: string;
          p_ok: boolean;
          p_provider: string;
        };
        Returns: Json;
      };
      admin_touch_cms_media_last_upload: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      admin_get_cms_media_library_stats: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_portal_users: {
        Args: {
          p_page?: number;
          p_page_size?: number;
          p_portal?: string;
          p_search?: string | null;
          p_status?: string;
          p_tms_subfilter?: string;
        };
        Returns: Json;
      };
      admin_delete_portal_user: {
        Args: {
          p_user_id: string;
        };
        Returns: Json;
      };
      admin_provision_portal_user: {
        Args: {
          p_account_type: string;
          p_full_name: string;
          p_role_ids: string[];
          p_status: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      admin_replace_role_permissions: {
        Args: {
          p_permission_ids: string[];
          p_role_id: string;
        };
        Returns: Json;
      };
      admin_update_portal_user: {
        Args: {
          p_full_name: string;
          p_mfa_bypass?: boolean;
          p_mfa_enabled?: boolean;
          p_role_ids: string[];
          p_status: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      bootstrap_first_super_admin: {
        Args: {
          p_email: string;
          p_full_name: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      current_user_has_cms_access: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_can_assign_user_role: {
        Args: {
          p_role_id: string;
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_can_manage_staff_profile: {
        Args: {
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_can_revoke_user_role: {
        Args: {
          p_role_id: string;
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_can_view_staff_user_roles: {
        Args: {
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_has_permission: {
        Args: {
          p_permission_code: string;
        };
        Returns: boolean;
      };
      current_user_is_active_staff: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_is_super_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      get_current_user_permissions: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      get_cms_auth_context: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_storefront_auth_context: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      public_get_published_page_layout: {
        Args: {
          p_slug: string;
        };
        Returns: Json;
      };
      public_list_enabled_languages: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      public_list_enabled_currencies: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      public_get_current_exchange_rates: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      is_valid_bcp47_language_tag: {
        Args: {
          p_code: string;
        };
        Returns: boolean;
      };
      is_valid_iso4217_currency_code: {
        Args: {
          p_code: string;
        };
        Returns: boolean;
      };
      self_register_b2b_agent: {
        Args: {
          p_company_name: string;
          p_full_name: string;
          p_phone_country_code: string;
          p_phone_number: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      recover_super_admin: {
        Args: {
          p_new_email: string;
          p_new_full_name: string;
          p_new_user_id: string;
          p_reason?: string;
          p_revoke_status?: string;
          p_revoke_user_id?: string | null;
        };
        Returns: Json;
      };
      current_user_can_manage_engine_service: {
        Args: {
          p_service_type: string;
        };
        Returns: boolean;
      };
      admin_upsert_engine_global_defaults: {
        Args: {
          p_availability_defaults?: Json;
          p_base_currency: string;
          p_booking_defaults?: Json;
          p_default_cancellation_policy_id?: string | null;
          p_default_confirmation_mode?: string;
          p_default_cutoff_hours?: number;
          p_default_hold_minutes?: number;
          p_default_is_refundable?: boolean;
          p_default_tax_rate_bps?: number;
          p_default_timezone: string;
          p_default_tour_pricing_levels?: number;
          p_pricing_defaults?: Json;
          p_scope: string;
          p_tax_inclusive?: boolean;
        };
        Returns: Database["public"]["Tables"]["engine_global_defaults"]["Row"];
      };
      admin_upsert_service_pricing_config: {
        Args: {
          p_cancellation_policy_id?: string | null;
          p_currency_code?: string | null;
          p_is_active?: boolean;
          p_is_refundable?: boolean | null;
          p_override_settings?: Json;
          p_service_id: string;
          p_service_type: string;
          p_tax_inclusive?: boolean | null;
          p_tax_rate_bps?: number | null;
          p_tour_pricing_level_count?: number | null;
          p_use_global_cancellation_policy?: boolean;
          p_use_global_defaults?: boolean;
        };
        Returns: Database["public"]["Tables"]["service_pricing_configs"]["Row"];
      };
      admin_upsert_tour_pricing_levels: {
        Args: {
          p_levels: Json;
          p_pricing_rule_id: string;
          p_tour_id: string;
        };
        Returns: number;
      };
      admin_replace_cancellation_policy_windows: {
        Args: {
          p_default_scope?: string | null;
          p_owner_type: string;
          p_pricing_config_id?: string | null;
          p_windows: Json;
        };
        Returns: number;
      };
      admin_upsert_tour_pricing_rule: {
        Args: {
          p_adult_price_minor: number;
          p_child_price_minor?: number;
          p_days_of_week?: number[] | null;
          p_group_price_minor?: number | null;
          p_infant_price_minor?: number;
          p_is_active?: boolean;
          p_max_pax?: number | null;
          p_metadata?: Json;
          p_min_pax?: number;
          p_net_adult_cost_minor?: number | null;
          p_net_child_cost_minor?: number | null;
          p_pricing_config_id: string;
          p_pricing_model: string;
          p_priority?: number;
          p_rule_id?: string | null;
          p_rule_name: string;
          p_tour_id: string;
          p_valid_from?: string | null;
          p_valid_to?: string | null;
        };
        Returns: Database["public"]["Tables"]["tour_pricing_rules"]["Row"];
      };
      admin_delete_tour_pricing_rule: {
        Args: {
          p_rule_id: string;
        };
        Returns: boolean;
      };
      admin_upsert_service_availability_config: {
        Args: {
          p_availability_mode?: string;
          p_custom_settings?: Json;
          p_cutoff_hours?: number | null;
          p_default_capacity?: number | null;
          p_is_active?: boolean;
          p_max_advance_days?: number;
          p_min_advance_days?: number;
          p_operating_days?: number[];
          p_service_id: string;
          p_service_type: string;
          p_timezone?: string | null;
          p_use_global_defaults?: boolean;
        };
        Returns: Database["public"]["Tables"]["service_availability_configs"]["Row"];
      };
      admin_upsert_service_availability_rule: {
        Args: {
          p_availability_config_id: string;
          p_capacity_override?: number | null;
          p_cutoff_hours_override?: number | null;
          p_days_of_week?: number[] | null;
          p_end_date: string;
          p_is_active?: boolean;
          p_metadata?: Json;
          p_priority?: number;
          p_reason?: string;
          p_rule_id?: string | null;
          p_rule_type: string;
          p_start_date: string;
        };
        Returns: Database["public"]["Tables"]["service_availability_rules"]["Row"];
      };
      admin_delete_service_availability_rule: {
        Args: {
          p_rule_id: string;
        };
        Returns: boolean;
      };
      engine_create_booking: {
        Args: {
          p_agent_user_id?: string | null;
          p_booking_policy_snapshot?: Json | null;
          p_booking_status?: string;
          p_channel: string;
          p_currency_code: string;
          p_customer_user_id?: string | null;
          p_discount_minor?: number;
          p_exchange_rate_snapshot?: Json | null;
          p_hold_expires_at?: string | null;
          p_idempotency_key?: string | null;
          p_items: Json;
          p_lead_guest_email: string;
          p_lead_guest_name: string;
          p_lead_guest_nationality?: string | null;
          p_lead_guest_phone?: string;
          p_metadata?: Json;
          p_payment_status?: string;
          p_special_requests?: string;
          p_subtotal_minor: number;
          p_tax_minor?: number;
          p_total_minor: number;
        };
        Returns: Database["public"]["Tables"]["bookings"]["Row"];
      };
      admin_update_booking_status: {
        Args: {
          p_booking_id: string;
          p_new_booking_status: string;
          p_reason?: string;
        };
        Returns: Database["public"]["Tables"]["bookings"]["Row"];
      };
      admin_update_booking_payment_status: {
        Args: {
          p_amount_paid_minor?: number | null;
          p_booking_id: string;
          p_new_payment_status: string;
          p_reason?: string;
        };
        Returns: Database["public"]["Tables"]["bookings"]["Row"];
      };
      admin_record_booking_payment_outcome: {
        Args: {
          p_amount_paid_minor?: number | null;
          p_booking_id: string;
          p_new_booking_status: string;
          p_new_payment_status: string;
          p_reason?: string;
          p_voucher_payload?: Json | null;
        };
        Returns: Database["public"]["Tables"]["bookings"]["Row"];
      };
      admin_save_bulk_price_draft: {
        Args: {
          p_code_items?: Json;
          p_items?: Json;
          p_notes?: string;
          p_service_type?: string;
          p_submission_id?: string | null;
          p_title?: string;
        };
        Returns: Database["public"]["Tables"]["bulk_price_submissions"]["Row"];
      };
      admin_submit_bulk_price_draft: {
        Args: {
          p_submission_id: string;
        };
        Returns: Database["public"]["Tables"]["bulk_price_submissions"]["Row"];
      };
      admin_approve_bulk_price_submission: {
        Args: {
          p_submission_id: string;
        };
        Returns: Json;
      };
      admin_reject_bulk_price_submission: {
        Args: {
          p_reason: string;
          p_submission_id: string;
        };
        Returns: Database["public"]["Tables"]["bulk_price_submissions"]["Row"];
      };
      admin_delete_bulk_price_submission: {
        Args: {
          p_submission_id: string;
        };
        Returns: boolean;
      };
      admin_update_tour_service_code: {
        Args: {
          p_expected_updated_at?: string | null;
          p_service_code?: string | null;
          p_tour_id: string;
        };
        Returns: Json;
      };
      auth_is_current_mfa_verified: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      auth_record_user_mfa_verification: {
        Args: {
          p_method: string;
          p_session_id: string;
          p_ttl_seconds?: number;
          p_user_id: string;
        };
        Returns: Json;
      };
      auth_revoke_current_mfa_session: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      auth_revoke_user_mfa_sessions: {
        Args: {
          p_session_id?: string | null;
          p_user_id: string;
        };
        Returns: number;
      };
      storefront_get_service_availability_context: {
        Args: {
          p_service_date: string;
          p_service_id: string;
          p_service_type: string;
        };
        Returns: Json | null;
      };
      storefront_get_tour_pricing_context: {
        Args: {
          p_service_date: string;
          p_tour_id: string;
        };
        Returns: Json | null;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type PublicTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
